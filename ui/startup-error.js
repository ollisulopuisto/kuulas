// A startup failure named by stage: the engine's own words (Safari's "The string did not
// match the expected pattern.") say nothing about which part of the start failed, so the
// toast names the stage that threw, and the report that follows points at the code.
export function startupError(stage, error) {
  return { stage, error: error instanceof Error ? error.message : String(error) };
}
