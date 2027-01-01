// A picked value shows at once and never stays when the device does not take it.
const { test, expect } = require("card-tests");
const { hass, id, states } = require("./mugs");

const shownTarget = (card) => card.get(".val").innerText();
const shownPreset = (card) => card.get("select").inputValue();
const shownColor = (card) => card.get("[data-act='led']").inputValue();
const PICKS = [
  ["target", (card) => card.get("[data-dir='1']").click(), shownTarget, "55 °C", "55.5 °C", { target_temp: 55.5 }, { target_temp: 60 }, "60 °C"],
  ["preset", (card) => card.get("select").selectOption("coffee"), shownPreset, "latte", "coffee", { temperature_preset: "coffee" }, { temperature_preset: "my-blend" }, "my-blend"],
  ["LED", (card) => card.get("[data-act='led']").fill("#ff8000"), shownColor, "#0080ff", "#ff8000",
    { led: { attributes: { rgb_color: [255, 127, 0] } } }, { led: { attributes: { rgb_color: [0, 255, 0] } } }, "#00ff00"],
];

for (const [name, pick, shown, before, picked, reported, other, otherShown] of PICKS) {
  test(`${name}: stays until the device reports it`, async ({ card, page }) => {
    await page.clock.install();
    await card.mount("ember-card", {}, hass());
    await pick(card);
    expect(await shown(card)).toBe(picked);
    await page.clock.runFor(1000);
    await card.set(states({ current_temp: 52 }));
    expect(await shown(card)).toBe(picked);
    // from then on the device has the say
    await card.set(states(reported));
    await card.set(states(other));
    expect(await shown(card)).toBe(otherShown);
  });

  test(`${name}: back to the real value after an error or without an answer`, async ({ card, page }) => {
    await page.clock.install();
    await card.mount("ember-card", {}, hass());
    await card.answer({ error: "Not now" });
    await pick(card);
    await page.clock.runFor(1000);
    await expect(card.get(".msg")).toContainText("Not now");
    expect(await shown(card)).toBe(before);

    await card.answer({});
    await pick(card);
    await page.clock.runFor(1000);
    expect(await card.calls()).toHaveLength(2);
    await expect(card.get(".msg")).toHaveCount(0);
    expect(await shown(card)).toBe(picked);
    await page.clock.runFor(20000);
    expect(await shown(card)).toBe(before);
    await expect(card.get(".pending")).toHaveCount(0);
  });
}

test("a target back at the old value is sent and done", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("ember-card", {}, hass());
  await card.get("[data-dir='1']").click();
  await card.get("[data-dir='-1']").click();
  await page.clock.runFor(1000);
  expect((await card.calls()).map((call) => call.data)).toEqual([{ entity_id: id("target_temp"), value: 55 }]);
  await expect(card.get(".pending")).toHaveCount(0);
});

test("row: keep warm works again after an error", async ({ card }) => {
  await card.mount("ember-card", { mode: "row" }, hass());
  await card.answer({ error: "Not now" });
  await card.get("[data-act='toggle']").click();
  await expect(card.get(".msg")).toContainText("Not now");
  await card.answer({});
  await card.get("[data-act='toggle']").click();
  await expect(card.get(".msg")).toHaveCount(0);
  expect(await card.calls()).toHaveLength(2);
});
