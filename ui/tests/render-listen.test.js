// Listening to the rendered mix: its button, the banner, the automatic
// return to the edit, and the automix dialog's "Only the In/Out range" box.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEFAULT_AUTOMIX, migrateForm } from "../automix-model.js";
import {
  leftStaleRender,
  mixButton,
  mixStart,
  rangeChoice,
  renderBanner,
  renderWhen,
  selectionChoice,
  spanText,
  withRange,
} from "../render-listen-model.js";
import { WORKSPACE_TOOLBARS } from "../toolbar-model.js";

const RATE = 48000;
const t = (key, values = {}) => `${key}${JSON.stringify(values)}`;
const when = (iso) => `when(${iso})`;

const render = (over = {}) => ({
  available: true,
  current: true,
  missing: false,
  listening: false,
  name: "Episode automixer 2026-10-21 12-00-00.wav",
  range: null,
  set_at: "2026-10-21T12:00:00+03:00",
  reason: null,
  ...over,
});

// Owner 2026-12-22: one button in the Sound workspace instead of the Edit | Mix switch.
describe("mixButton", () => {
  test("no mix: no button", () => {
    assert.equal(mixButton(null, t), null);
    assert.equal(mixButton(render({ available: false }), t), null);
  });

  test("a mix that matches the edit: play it", () => {
    const b = mixButton(render(), t);
    assert.equal(b.id, "transport.render_listen");
    assert.equal(b.label, t("ui.render.play"));
    assert.equal(b.icon, "play");
    assert.match(b.tip, /ui\.render\.mix_title/);
    assert.equal(b.enabled, true);
  });

  test("while it plays: the same button leads back to the edit", () => {
    const b = mixButton(render({ listening: true }), t);
    assert.equal(b.id, "transport.render_listen");
    assert.equal(b.label, t("ui.render.to_edit"));
  });

  test("the edit changed, or the file is gone: mix again, and the tip says why", () => {
    const stale = mixButton(render({ current: false, reason: "edited" }), t);
    assert.equal(stale.id, "export.automix");
    assert.equal(stale.label, t("ui.render.again"));
    assert.match(stale.tip, /stale_title/);
    for (const reason of ["missing", "changed"]) {
      const b = mixButton(render({ current: false, reason }), t);
      assert.equal(b.id, "export.automix");
      assert.equal(b.tip, t("ui.render.missing_title", { name: render().name }));
    }
  });
});

describe("mixButton beside the user's own buttons", () => {
  test("Mix again shows although Automix, the same command, is in the toolbar", () => {
    const stale = render({ current: false, reason: "edited" });
    assert.equal(mixButton(stale, t, WORKSPACE_TOOLBARS.sound).id, "export.automix");
  });

  test("a pinned Listen to the rendered mix is not doubled", () => {
    assert.equal(mixButton(render(), t, ["transport.render_listen"]), null);
  });
});

describe("mixStart", () => {
  test("a whole mix plays from the playhead", () => {
    assert.equal(mixStart(render(), 500), 500);
  });

  test("a mixed range plays from its start when the playhead is outside it", () => {
    const part = render({ range: [100, 200] });
    assert.equal(mixStart(part, 150), 150);
    assert.equal(mixStart(part, 100), 100);
    assert.equal(mixStart(part, 200), 100);
    assert.equal(mixStart(part, 0), 100);
  });
});

describe("renderBanner", () => {
  test("hidden while not listening", () => {
    assert.equal(renderBanner(render(), RATE, t, when).visible, false);
    assert.equal(renderBanner(null, RATE, t, when).visible, false);
  });

  test("a whole render: the name and when it was rendered, the level note as title", () => {
    const b = renderBanner(render({ listening: true }), RATE, t, when);
    assert.equal(b.visible, true);
    assert.equal(
      b.text,
      t("ui.render.banner", { name: render().name, when: when(render().set_at) }),
    );
    assert.equal(b.title, t("ui.render.banner_title"));
  });

  test("a range render also names the range and says the levels are the excerpt's", () => {
    const b = renderBanner(
      render({ listening: true, range: [RATE * 61, RATE * 125] }),
      RATE,
      t,
      when,
    );
    assert.match(b.text, /ui\.render\.banner_range/);
    assert.ok(b.text.includes(JSON.stringify({ span: "01:01-02:05" }).slice(1, -1)));
  });
});

describe("leftStaleRender", () => {
  test("listening, then an edit made it stale: true (the notice)", () => {
    const before = render({ listening: true });
    const after = render({ listening: false, current: false, reason: "edited" });
    assert.equal(leftStaleRender(before, after), true);
  });

  test("Back to the edit (still current) is no notice", () => {
    assert.equal(leftStaleRender(render({ listening: true }), render()), false);
  });

  test("not listening before: no notice", () => {
    assert.equal(leftStaleRender(render(), render({ current: false })), false);
    assert.equal(leftStaleRender(null, render({ current: false })), false);
  });

  test("an undo that removed the record ends listening with the notice too", () => {
    const after = { available: false, current: false, listening: false };
    assert.equal(leftStaleRender(render({ listening: true }), after), true);
  });
});

describe("selectionChoice (the automixer honours the selection)", () => {
  const length = RATE * 60;
  const sel = { source: "clips", range: [RATE * 10, RATE * 20], trackIds: ["a"], names: ["Anna"] };
  test("a selection longer than a second is on offer, with its tracks", () => {
    assert.deepEqual(selectionChoice(sel, { length, rate: RATE }), {
      enabled: true,
      range: [RATE * 10, RATE * 20],
      trackIds: ["a"],
      names: ["Anna"],
    });
  });
  test("no selection, or one too short, is off", () => {
    assert.equal(selectionChoice(null, { length, rate: RATE }).enabled, false);
    const tiny = { ...sel, range: [0, RATE / 2] };
    assert.equal(selectionChoice(tiny, { length, rate: RATE }).enabled, false);
  });
  test("withRange sends the range and the tracks of a ticked choice", () => {
    const choice = selectionChoice(sel, { length, rate: RATE });
    assert.deepEqual(withRange({ x: 1 }, "1", choice), {
      x: 1,
      range: [RATE * 10, RATE * 20],
      track_ids: ["a"],
    });
    assert.deepEqual(withRange({ x: 1 }, "", choice), { x: 1 });
  });
});

describe("rangeChoice", () => {
  const length = RATE * 60;

  test("both marks, longer than 1 s and shorter than the project: enabled", () => {
    assert.deepEqual(rangeChoice({ inPoint: RATE, outPoint: RATE * 3, length, rate: RATE }), {
      enabled: true,
      range: [RATE, RATE * 3],
    });
  });

  test("marks in either order are a range", () => {
    assert.deepEqual(rangeChoice({ inPoint: RATE * 3, outPoint: RATE, length, rate: RATE }).range, [
      RATE,
      RATE * 3,
    ]);
  });

  test("a missing mark, 1 s or less, or the whole project: disabled", () => {
    const off = { enabled: false, range: null };
    assert.deepEqual(rangeChoice({ inPoint: null, outPoint: RATE, length, rate: RATE }), off);
    assert.deepEqual(rangeChoice({ inPoint: RATE, outPoint: undefined, length, rate: RATE }), off);
    assert.deepEqual(rangeChoice({ inPoint: RATE, outPoint: RATE * 2, length, rate: RATE }), off);
    assert.deepEqual(rangeChoice({ inPoint: 0, outPoint: length, length, rate: RATE }), off);
    assert.deepEqual(rangeChoice({ inPoint: 0, outPoint: length + 9, length, rate: RATE }), off);
  });

  test("withRange adds the range only while the box is on and the range is allowed", () => {
    const body = { target_lufs: -16 };
    const choice = { enabled: true, range: [RATE, RATE * 3] };
    assert.deepEqual(withRange(body, "1", choice), { ...body, range: [RATE, RATE * 3] });
    assert.deepEqual(withRange(body, "", choice), body);
    assert.deepEqual(withRange(body, "1", { enabled: false, range: null }), body);
  });
});

describe("the remembered dialog form", () => {
  test("the range box is part of the form values, off by default and remembered", () => {
    assert.equal(DEFAULT_AUTOMIX.onlyRange, "");
    assert.equal(migrateForm({ onlyRange: "1" }).onlyRange, "1");
    assert.equal(migrateForm({ targetLufs: "-14" }).onlyRange, "");
  });
});

describe("renderWhen", () => {
  test("the Helsinki date, whatever the zone of the stored time", () => {
    // 23:30 UTC on 20.10. is 02:30 on 21.10. in Helsinki (UTC+3 in October).
    assert.equal(
      renderWhen("2026-10-20T23:30:00+00:00", "2:30 am Helsinki"),
      "21.10. 2:30 am Helsinki",
    );
  });
});

describe("spanText", () => {
  test("mm:ss-mm:ss of a range, minutes past an hour not wrapped", () => {
    assert.equal(spanText([RATE * 61, RATE * 125], RATE), "01:01-02:05");
    assert.equal(spanText([0, RATE * 3700], RATE), "00:00-61:40");
  });
});
