"""The macOS menu bar copy of the in-window menu (docs/desktop.md, "The native menu bar").

The page sends its resolved menu (``ui/native-menu.js``); this module draws it as native
menus after pywebview's app menu. A native item does nothing itself: choosing it hands
``{"id", "arg"?}`` to ``run``, which sends it back to the page to run the same command as
the in-window item. Keys travel as combos and are bound as real key equivalents, so AppKit
draws them aligned with the submenu arrows (#330). A key activation is swallowed
(``_key_triggered``): the keymap stays the one owner of keys and nothing fires twice.

pywebview's own Edit and View menus are taken apart. Their Cut, Copy, Paste and Select
All (the responder-chain items a text field needs) stay in our Edit menu, hidden, and
hold the keys. Ours are the ones shown: a click runs our command, or, when a text field
has the focus, comes back from the page as ``native_edit``. Enter Full Screen closes our
View menu.
Nothing here may stop the window: every failure is logged and the default menus stay.
"""

from __future__ import annotations

import json
import logging
import sys
from collections.abc import Callable
from typing import Any

from .messages import t

log = logging.getLogger("kuulas.native_menu")

MAX_ITEMS = 800
MAX_DEPTH = 3
MAX_LABEL = 120

#: Marks the top-level items this module added, so a later install can remove them.
MENU_TAG = 0x4B4D
#: Marks the item ``add_app_item`` put in the app menu.
APP_ITEM_TAG = 0x4B4E
#: The spec's menu whose items go in the app menu itself (Settings…), not in the bar.
APP_MENU_ID = "app"

#: Our commands that have a native twin, and its action (a text field needs that one).
NATIVE_EDITS = {
    "edit.cut": "cut:",
    "edit.copy": "copy:",
    "edit.paste": "paste:",
    "edit.select_all": "selectAll:",
}
_NATIVE_EDIT_ACTIONS = frozenset(NATIVE_EDITS.values())
_FULL_SCREEN_ACTION = "toggleFullScreen:"

#: Narrowest right edge of the key hint inside a menu, in points. A menu with longer
#: titles pushes it out (``hint_tab``), so a long title never wraps its key.
_HINT_TAB = 300.0
#: Space between the widest title and the widest key hint of one menu, in points.
_HINT_GAP = 28.0
#: Room AppKit keeps at the right of an item for a submenu arrow, in points.
_ARROW = 18.0
#: Fallback width of one character when AppKit cannot measure, in points.
_CHAR_PT = 7.5

#: What pywebview's menus held, kept across installs (an install moves them).
_kept: dict[str, list[Any]] = {"edit": [], "view": []}
_target: Any = None
#: What the bar holds now: the main menu it was drawn into, the spec's shape (all but
#: enabled and checked), and each of our leaf items by its path of indexes in the spec.
#: A spec of the same shape only sets enabled/checked on these items. A full redraw
#: measures every title and rebuilds hundreds of items on the main thread, and the page
#: sends a new spec whenever an item's state flips (the playhead crossing a clip, a zoom
#: step), which stalled scrolling and pinching in the window (owner 2026-12-11).
_installed: dict[str, Any] = {"main": None, "shape": None, "leaves": {}}

#: The keyEquivalent character for each named key a combo can carry (see ui/keys.js).
_NAMED_KEYS = {
    "Space": " ",
    "Enter": "\r",
    "Escape": "\x1b",
    "Backspace": "\x08",
    "Delete": "\x7f",
    "Tab": "\t",
    "Comma": ",",
    "Home": "\uf729",
    "End": "\uf72b",
    "PageUp": "\uf72c",
    "PageDown": "\uf72d",
    "ArrowUp": "\uf700",
    "ArrowDown": "\uf701",
    "ArrowLeft": "\uf702",
    "ArrowRight": "\uf703",
}
_NAMED_KEYS.update({f"F{n}": chr(0xF703 + n) for n in range(1, 13)})

#: (combo flag, modern AppKit name, classic name, value) for each modifier.
_MOD_FLAGS = (
    ("mod", "NSEventModifierFlagCommand", "NSCommandKeyMask", 1 << 20),
    ("ctrl", "NSEventModifierFlagControl", "NSControlKeyMask", 1 << 18),
    ("alt", "NSEventModifierFlagOption", "NSAlternateKeyMask", 1 << 19),
    ("shift", "NSEventModifierFlagShift", "NSShiftKeyMask", 1 << 17),
)


def _mod_mask(appkit: Any, combo: dict) -> int:
    """The NSEventModifierFlags for a spec combo."""
    mask = 0
    for flag, modern, classic, fallback in _MOD_FLAGS:
        if combo.get(flag):
            mask |= int(getattr(appkit, modern, getattr(appkit, classic, fallback)))
    return mask


def _key_equivalent(appkit: Any, combo: dict) -> tuple[str, int] | None:
    """(character, modifier mask) for a spec combo, or None when AppKit cannot draw it.

    Position-matched keys (the ``[ ] ` \\`` group, matched by key code so a Finnish board
    types them from elsewhere) keep the text hint: a character binding would point at a
    key the user does not have. Symbol keys (kind ``char``) already carry their Shift in
    the character, so the mask must not repeat it.
    """
    if combo.get("kind") == "physical":
        return None
    key = combo.get("key", "")
    if len(key) == 1:
        if key.isalpha():
            char = key.lower()
        elif key.isdigit() or combo.get("kind") == "char":
            char = key
        else:
            return None
    else:
        char = _NAMED_KEYS.get(key)
        if char is None:
            return None
    if combo.get("kind") == "char":
        combo = {**combo, "shift": False}  # the character already carries its Shift
    return char, _mod_mask(appkit, combo)


def _text(value: Any) -> str:
    return str(value)[:MAX_LABEL] if isinstance(value, (str, int, float)) else ""


def normalize_spec(raw: Any) -> list[dict]:
    """The page's menu, cleaned: a list of ``{id, label, items}``, else ``[]``."""
    budget = [MAX_ITEMS]

    def items(entries: Any, depth: int) -> list[dict]:
        out: list[dict] = []
        if not isinstance(entries, list) or depth > MAX_DEPTH:
            return out
        for entry in entries:
            if budget[0] <= 0:
                break
            if not isinstance(entry, dict):
                continue
            kind = entry.get("kind")
            if kind == "separator":
                out.append({"kind": "separator"})
            elif kind == "submenu":
                budget[0] -= 1
                inner = items(entry.get("items"), depth + 1)
                if inner:
                    out.append(
                        {
                            "kind": "submenu",
                            "label": _text(entry.get("label")),
                            "items": inner,
                        }
                    )
            elif kind == "item":
                ident = entry.get("id")
                if not isinstance(ident, str) or not ident:
                    continue
                budget[0] -= 1
                clean = {
                    "kind": "item",
                    "id": ident[:MAX_LABEL],
                    "label": _text(entry.get("label")),
                    "keys": _text(entry.get("keys")),
                    "enabled": bool(entry.get("enabled")),
                }
                combo = entry.get("combo")
                if isinstance(combo, dict):
                    key = combo.get("key")
                    if isinstance(key, str) and 0 < len(key) <= 24:
                        clean["combo"] = {
                            "mod": bool(combo.get("mod")),
                            "ctrl": bool(combo.get("ctrl")),
                            "alt": bool(combo.get("alt")),
                            "shift": bool(combo.get("shift")),
                            "key": key,
                            "kind": (
                                combo.get("kind")
                                if combo.get("kind") in ("code", "char", "physical")
                                else "code"
                            ),
                        }
                if isinstance(entry.get("arg"), str):
                    clean["arg"] = entry["arg"]
                if isinstance(entry.get("checked"), bool):
                    clean["checked"] = entry["checked"]
                out.append(clean)
        return out

    menus: list[dict] = []
    for menu in raw if isinstance(raw, list) else []:
        if not isinstance(menu, dict):
            continue
        inner = items(menu.get("items"), 1)
        if inner:
            menus.append(
                {
                    "id": _text(menu.get("id")),
                    "label": _text(menu.get("label")),
                    "items": inner,
                }
            )
    return menus


def hint_suffix(keys: str) -> str:
    """The key hint as text after the title, for when the title cannot hold a tab stop."""
    return f"  {keys}" if keys else ""


def _key_triggered(appkit: Any) -> bool:
    """True when the item was activated by its key equivalent, not by the mouse.

    The keymap in the page owns keys: it sees the key first (the window gets a key
    equivalent before the main menu does), so a menu item's key equivalent exists only
    to draw the shortcut aligned with the submenu arrows (#330). When the activation
    arrives with a key event as the current event, the press is the keymap's business
    and the menu activation is swallowed; a mouse click (or anything it cannot tell)
    runs the command.
    """
    try:
        event = appkit.NSApplication.sharedApplication().currentEvent()
        if event is None:
            return False
        key_down = int(getattr(appkit, "NSEventTypeKeyDown", 10))  # NSKeyDown
        return int(event.type()) == key_down
    except Exception:  # noqa: BLE001 - cannot tell: let the click through
        return False


def dispatch(target: Any, sender: Any) -> None:
    """A native item was chosen: hand its command to the runner."""
    try:
        payload = json.loads(str(sender.representedObject()))
    except (TypeError, ValueError):
        return
    if isinstance(payload, dict) and isinstance(payload.get("id"), str):
        target.run(payload)


def _make_target(appkit: Any, run: Callable[[dict], None]) -> Any:
    """The object menu items call: one PyObjC class per process, runner swapped."""
    global _target  # noqa: PLW0603 - one PyObjC class per process
    if _target is None:

        class KuulasMenuTarget(appkit.NSObject):
            def invoke_(self, sender):
                if _key_triggered(appkit):
                    # a key press: the page's keymap owns it, the menu only drew it
                    return
                dispatch(self, sender)

        _target = KuulasMenuTarget.alloc().init()
    _target.run = run
    return _target


def hint_tab(titles_and_keys: list[tuple[float, float]]) -> float:
    """Right edge of the key column for one menu, from each item's (title, keys) width.

    The widest title, a gap and the widest key hint, never less than ``_HINT_TAB``, plus
    the arrow room: every key ends at the same x and no title is longer than the tab.
    """
    wide = max((t + _HINT_GAP + k for t, k in titles_and_keys if k > 0), default=0.0)
    return max(_HINT_TAB, wide + _ARROW)


def _width(appkit: Any, text: str) -> float:
    """Width of ``text`` in the menu font, or an estimate when AppKit cannot say."""
    try:
        font = appkit.NSFont.menuFontOfSize_(0)
        size = appkit.NSAttributedString.alloc().initWithString_attributes_(
            text, {appkit.NSFontAttributeName: font}
        ).size()
        width = float(size.width)
    except Exception:  # noqa: BLE001 - a missing class or a mock: estimate
        width = 0.0
    return width if width > 0 else len(text) * _CHAR_PT


def _menu_tab(appkit: Any, entries: list[dict]) -> float:
    """The key column's right edge for the leaf items of one menu."""
    return hint_tab(
        [
            (_width(appkit, e["label"]), _width(appkit, e["keys"]) if e["keys"] else 0.0)
            for e in entries
            if e.get("kind") == "item"
        ]
    )


def _titled(
    appkit: Any, title: str, keys: str, tab: float = _HINT_TAB
) -> tuple[str, Any]:
    """(plain title, attributed title or None): key right-aligned if AppKit can."""
    if not keys:
        return title, None
    try:
        style = appkit.NSMutableParagraphStyle.alloc().init()
        stop = appkit.NSTextTab.alloc().initWithTextAlignment_location_options_(
            appkit.NSTextAlignmentRight, tab, {}
        )
        style.setTabStops_([stop])
        text = appkit.NSMutableAttributedString.alloc().initWithString_(
            f"{title}\t{keys}"
        )
        text.addAttribute_value_range_(
            appkit.NSParagraphStyleAttributeName, style, (0, len(title) + 1 + len(keys))
        )
        return title + hint_suffix(keys), text
    except Exception:  # noqa: BLE001 - any AppKit gap falls back to the plain suffix
        return title + hint_suffix(keys), None


def _leaf(appkit: Any, entry: dict, target: Any, tab: float = _HINT_TAB) -> Any:
    equivalent = _key_equivalent(appkit, entry["combo"]) if entry.get("combo") else None
    if equivalent is not None:
        # A real key equivalent: AppKit draws the key in its own column, aligned with
        # the submenu arrows (#330). Key activations are swallowed in the target.
        node = appkit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(
            entry["label"], "invoke:", equivalent[0]
        )
        node.setKeyEquivalentModifierMask_(equivalent[1])
    else:
        plain, attributed = _titled(appkit, entry["label"], entry["keys"], tab)
        node = appkit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(
            plain, "invoke:", ""
        )
        if attributed is not None:
            node.setAttributedTitle_(attributed)
    node.setTarget_(target)
    payload = {"id": entry["id"]}
    if "arg" in entry:
        payload["arg"] = entry["arg"]
    node.setRepresentedObject_(json.dumps(payload))
    node.setEnabled_(entry["enabled"])
    if entry.get("checked"):
        node.setState_(1)
    return node


def _fill(
    appkit: Any,
    menu: Any,
    entries: list[dict],
    target: Any,
    native: list[Any],
    *,
    swap: bool = False,
    leaves: dict | None = None,
    path: tuple = (),
) -> None:
    """``swap``: pywebview's clipboard items hold the keys of ours (if it had any).
    ``leaves`` collects our items by their path (``_installed``)."""
    tab = _menu_tab(appkit, entries)
    for index, entry in enumerate(entries):
        kind = entry["kind"]
        if kind == "separator":
            menu.addItem_(appkit.NSMenuItem.separatorItem())
        elif kind == "submenu":
            node = appkit.NSMenuItem.alloc().init()
            node.setTitle_(entry["label"])
            sub = appkit.NSMenu.alloc().initWithTitle_(entry["label"])
            sub.setAutoenablesItems_(False)
            _fill(appkit, sub, entry["items"], target, [], leaves=leaves,
                  path=(*path, index))
            node.setSubmenu_(sub)
            menu.addItem_(node)
        elif swap and entry["id"] in NATIVE_EDITS:
            # Cmd+C with a text field focused must reach the native item, so ours shows
            # its key as text only. Always enabled, and so not among ``leaves``: the
            # page's state does not know what a text field can copy.
            for kept in native:
                _detach(kept)
                kept.setHidden_(True)
                kept.setAllowsKeyEquivalentWhenHidden_(True)
                menu.addItem_(kept)
            native.clear()
            shown = {k: v for k, v in entry.items() if k != "combo"}
            menu.addItem_(_leaf(appkit, {**shown, "enabled": True}, target, tab))
        else:
            node = _leaf(appkit, entry, target, tab)
            if leaves is not None:
                leaves[(*path, index)] = node
            menu.addItem_(node)


def _detach(node: Any) -> None:
    parent = node.menu()
    if parent is not None:
        parent.removeItem_(node)


def _action(item: Any) -> str:
    """The item's action as text (PyObjC may hand a selector over as bytes)."""
    action = item.action()
    return action.decode() if isinstance(action, bytes) else str(action or "")


def _pywebview_menu(item: Any) -> str | None:
    """``"edit"`` or ``"view"`` when ``item`` is pywebview's own menu, else None. Known
    by what is in it: pywebview leaves the bar item untitled, whose title AppKit then
    makes up, and the submenu's title depends on the language. Going by titles left "Edit"
    and "View" after ours (owner's screenshots, 2026-12-12 and 2026-12-21)."""
    sub = item.submenu()
    if sub is None or item.tag() == MENU_TAG:
        return None
    actions = {_action(i) for i in sub.itemArray()}
    if actions & _NATIVE_EDIT_ACTIONS:
        return "edit"
    return "view" if _FULL_SCREEN_ACTION in actions else None


def _take_pywebview_menus(main: Any, taken: list | None = None) -> None:
    """Move pywebview's Edit and View contents out of the bar into ``_kept``. ``taken``
    collects ``(top item, submenu, its items, position)`` to put them back on failure."""
    original = list(main.itemArray())
    for item in original:
        kind = _pywebview_menu(item)
        if kind is None:
            continue
        sub = item.submenu()
        if taken is not None:
            taken.append((item, sub, list(sub.itemArray()), original.index(item)))
        _kept[kind] = [
            i for i in sub.itemArray()
            if kind == "view" or _action(i) in _NATIVE_EDIT_ACTIONS
        ]
        main.removeItem_(item)


#: pywebview names the app menu after the process ("kuulas"); the bundle's name is this.
_APP_NAME = "Kuulas"


def _name_app_menu(main: Any) -> None:
    """Spell the app menu and its items "Kuulas": "About kuulas" becomes "About Kuulas".
    The About item keeps pywebview's standard-panel action, which shows the bundle's
    name, icon and version."""
    items = main.itemArray()
    if not items:
        return
    app_item = items[0]
    sub = app_item.submenu()
    for node in [app_item, sub, *(sub.itemArray() if sub is not None else [])]:
        if node is not None and "kuulas" in str(node.title()):
            node.setTitle_(str(node.title()).replace("kuulas", _APP_NAME))


def add_app_item(label: str, action: str, target: Any, *, appkit: Any = None) -> bool:
    """Put one item right after About in the app menu, where a Mac app has Check for
    Updates…, so it is there before any project is open. Main thread only. False when
    there is no menu yet. A second call replaces the item."""
    if appkit is None:
        import AppKit as appkit  # noqa: PLC0415, N813
    main = appkit.NSApplication.sharedApplication().mainMenu()
    items = main.itemArray() if main is not None else []
    sub = items[0].submenu() if len(items) else None
    if sub is None:
        return False
    for old in [i for i in sub.itemArray() if i.tag() == APP_ITEM_TAG]:
        sub.removeItem_(old)
    node = appkit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(
        label, action, "")
    node.setTarget_(target)
    node.setTag_(APP_ITEM_TAG)
    sub.insertItem_atIndex_(node, min(1, len(sub.itemArray())))
    return True


def native_edit(command: Any, *, platform: str | None = None, appkit: Any = None,
                main_thread: Callable[[Callable[[], None]], None] | None = None) -> bool:
    """Edit > Cut, Copy, Paste or Select All chosen while a text field has the focus: send
    the native action to it. Only those four; True once queued. Never raises."""
    platform = sys.platform if platform is None else platform
    action = NATIVE_EDITS.get(command) if isinstance(command, str) else None
    if platform != "darwin" or action is None:
        return False
    try:
        if appkit is None:
            import AppKit as appkit  # noqa: PLC0415, N813
        if main_thread is None:
            from PyObjCTools import AppHelper  # noqa: PLC0415

            main_thread = AppHelper.callAfter
        app = appkit.NSApplication.sharedApplication()
        main_thread(lambda: app.sendAction_to_from_(action, None, None))
    except Exception as e:  # noqa: BLE001 - a missing hook must not stop the window
        log.warning(t("log.desktop.native_menu_failed", error=str(e)))
        return False
    return True


def _build(
    spec: list[dict],
    run: Callable[[dict], None],
    appkit: Any,
    target_factory: Callable[[Callable[[dict], None]], Any] | None,
) -> bool:
    main = appkit.NSApplication.sharedApplication().mainMenu()
    if main is None:
        return False
    target = target_factory(run) if target_factory else _make_target(appkit, run)
    _remove_ours(main)
    taken: list = []
    _take_pywebview_menus(main, taken)
    leaves: dict = {}
    _installed.update(main=None, shape=None, leaves={})
    try:
        _draw(spec, main, appkit, target, leaves)
    except Exception:
        _restore(main, taken)
        raise
    # Only once the draw held: a failed install leaves the app menu as pywebview made it.
    _name_app_menu(main)
    _installed.update(main=main, shape=_shape(spec), leaves=leaves)
    return True


def _shape(spec: list[dict]) -> str:
    """The spec without the item states: equal shapes differ only in enabled/checked."""
    def strip(entries: list[dict]) -> list[dict]:
        out = []
        for entry in entries:
            clean = {k: v for k, v in entry.items() if k not in ("enabled", "checked")}
            if "items" in clean:
                clean["items"] = strip(clean["items"])
            out.append(clean)
        return out
    return json.dumps(strip(spec), sort_keys=True)


def _same_shape(spec: list[dict], appkit: Any) -> bool:
    main = appkit.NSApplication.sharedApplication().mainMenu()
    return (main is not None and main is _installed["main"]
            and _installed["shape"] == _shape(spec) and not _stray_menus(main))


def _stray_menus(main: Any) -> bool:
    """pywebview's own Edit or View is in the bar again (it may add them after the
    first draw): the next install must draw in full, which takes them (owner's
    screenshot, 2026-12-12: English "Edit" and "View" after "Ohje")."""
    return any(_pywebview_menu(item) for item in main.itemArray())


def _apply_states(spec: list[dict]) -> None:
    """Set enabled/checked on the items already in the bar; nothing is rebuilt."""
    leaves = _installed["leaves"]

    def walk(entries: list[dict], path: tuple) -> None:
        for index, entry in enumerate(entries):
            here = (*path, index)
            if entry["kind"] == "submenu":
                walk(entry["items"], here)
            elif entry["kind"] == "item" and here in leaves:
                node = leaves[here]
                node.setEnabled_(entry["enabled"])
                node.setState_(1 if entry.get("checked") else 0)

    for number, menu in enumerate(spec):
        walk(menu["items"], (number,))


def _remove_ours(main: Any) -> None:
    """Take out what an earlier draw added: the menus, and our items in the app menu."""
    tops = main.itemArray()
    app_menu = tops[0].submenu() if len(tops) else None
    for menu in (main, app_menu):
        for old in [i for i in (menu.itemArray() if menu is not None else [])
                    if i.tag() == MENU_TAG]:
            menu.removeItem_(old)


def _draw_app_items(entries: list[dict], main: Any, appkit: Any, target: Any,
                    leaves: dict | None, number: int) -> None:
    """Settings… in the app menu, where a Mac app has it: in a group of its own after
    About and Check for Updates…."""
    tops = main.itemArray()
    sub = tops[0].submenu() if len(tops) else None
    if sub is None:
        problem = "no app menu"
        raise RuntimeError(problem)
    there = sub.itemArray()
    at = 2 if len(there) > 1 and there[1].tag() == APP_ITEM_TAG else 1
    nodes = [appkit.NSMenuItem.separatorItem()]
    tab = _menu_tab(appkit, entries)
    for index, entry in enumerate(entries):
        if entry["kind"] != "item":
            continue
        node = _leaf(appkit, entry, target, tab)
        if leaves is not None:
            leaves[(number, index)] = node
        nodes.append(node)
    for offset, node in enumerate(nodes):
        node.setTag_(MENU_TAG)
        sub.insertItem_atIndex_(node, min(at + offset, len(sub.itemArray())))


def _restore(main: Any, taken: list) -> None:
    """Put pywebview's own Edit and View back after a failed draw."""
    _remove_ours(main)
    for top, sub, items, position in sorted(taken, key=lambda t_: t_[3]):
        for node in items:
            _detach(node)
            if _action(node) in _NATIVE_EDIT_ACTIONS:
                node.setHidden_(False)
            sub.addItem_(node)
        _detach(top)
        main.insertItem_atIndex_(top, min(position, len(main.itemArray())))


def _draw(spec: list[dict], main: Any, appkit: Any, target: Any,
          leaves: dict | None = None) -> None:
    position = 1  # after the app menu
    for number, menu in enumerate(spec):
        if menu["id"] == APP_MENU_ID:
            _draw_app_items(menu["items"], main, appkit, target, leaves, number)
            continue
        top = appkit.NSMenuItem.alloc().init()
        top.setTitle_(menu["label"])
        top.setTag_(MENU_TAG)
        sub = appkit.NSMenu.alloc().initWithTitle_(menu["label"])
        sub.setAutoenablesItems_(False)
        native = list(_kept["edit"]) if menu["id"] == "edit" else []
        _fill(appkit, sub, menu["items"], target, native, swap=bool(native),
              leaves=leaves, path=(number,))
        if menu["id"] == "view" and _kept["view"]:
            sub.addItem_(appkit.NSMenuItem.separatorItem())
            for kept in _kept["view"]:
                _detach(kept)
                sub.addItem_(kept)
        top.setSubmenu_(sub)
        main.insertItem_atIndex_(top, position)
        position += 1


def install(
    spec: Any,
    run: Callable[[dict], None],
    *,
    platform: str | None = None,
    appkit: Any = None,
    main_thread: Callable[[Callable[[], None]], None] | None = None,
    target_factory: Callable[[Callable[[dict], None]], Any] | None = None,
    on_done: Callable[[bool], None] | None = None,
) -> bool:
    """Draw ``spec`` as the native menus. True once queued; False off macOS, for an empty
    spec, or when AppKit is missing. Never raises. The draw itself runs later on the
    main thread; ``on_done`` hears its real outcome, so the page keeps its in-window
    menu until the native one truly holds the menus (Devin review on #239)."""
    platform = sys.platform if platform is None else platform
    if platform != "darwin":
        return False
    menus = normalize_spec(spec)
    if not menus:
        return False
    try:
        if appkit is None:
            import AppKit as appkit  # noqa: PLC0415, N813
        if main_thread is None:
            from PyObjCTools import AppHelper  # noqa: PLC0415

            main_thread = AppHelper.callAfter
    except Exception as e:  # noqa: BLE001 - a missing hook must not stop the window
        log.warning(t("log.desktop.native_menu_failed", error=str(e)))
        return False
    result = {"ok": True}

    def work() -> None:
        try:
            if _same_shape(menus, appkit):
                _apply_states(menus)
                result["ok"] = True
            else:
                result["ok"] = _build(menus, run, appkit, target_factory)
        except Exception as e:  # noqa: BLE001 - the default menus stay
            result["ok"] = False
            log.warning(t("log.desktop.native_menu_failed", error=str(e)))
        if on_done is not None:
            on_done(result["ok"])

    main_thread(work)
    return result["ok"]
