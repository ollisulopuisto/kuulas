// The real index.html and app.js in a frame, with no server behind them: every /api answer but
// the locales is a 404. What is asked is only whether app.js runs to its end.
const out = document.getElementById("result");
const page = await (await fetch("/index.html")).text();
const catcher = `<base href="/"><script>
  window.faults = [];
  addEventListener("error", (e) => { if (e.message) faults.push(e.message); });
  addEventListener("unhandledrejection", (e) => faults.push(String(e.reason?.message ?? e.reason)));
</script>`;
const frame = document.createElement("iframe");
frame.style.cssText = "width:1400px;height:700px";
frame.srcdoc = page.replace("<head>", `<head>${catcher}`);
document.body.append(frame);
await new Promise((resolve) => setTimeout(resolve, 3000));
const doc = frame.contentDocument;
out.textContent = JSON.stringify({
  faults: frame.contentWindow.faults ?? ["the page did not load"],
  notice: doc.getElementById("notice")?.textContent ?? "",
  help: doc.getElementById("help-button").textContent,
  hints: [...doc.querySelectorAll("#keyhints kbd")].map((kbd) => kbd.textContent),
});
