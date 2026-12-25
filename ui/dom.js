// Making an element, in the two ways the panels and dialogs do it.

/** `<tag class="className">text</tag>`; `text` is always text, never markup. */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * The same from an object: `class`, `dataset`, the element's own properties, and anything
 * else as an attribute. `children` are nodes or strings.
 */
export function elWith(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "class") node.className = value;
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}
