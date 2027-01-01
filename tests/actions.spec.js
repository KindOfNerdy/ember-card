// Every control sends exactly its command, to its own device.
const { test, expect } = require("card-tests");
const { AWAKE, hass, id, states } = require("./mugs");

for (const mode of ["full", "row"]) {
  test(`${mode}: keep warm`, async ({ card }) => {
    await card.mount("ember-card", { mode }, hass());
    const button = card.get("[role='switch']");
    for (const [state, checked, service] of [["on", "true", "switch.turn_off"], ["off", "false", "switch.turn_on"]]) {
      await card.set(states({ temperature_control: state }));
      await expect(button).toHaveAttribute("aria-checked", checked);
      await button.click();
      await button.press("Enter");
      const call = { service, data: { entity_id: id("temperature_control") } };
      expect(await card.calls()).toEqual([call, call]);
    }
    expect(await card.events()).toEqual([]);
  });

  test(`${mode}: keep warm does what it showed when it was pressed`, async ({ card, page }) => {
    await card.mount("ember-card", { mode }, hass());
    await card.get("[role='switch']").hover();
    await page.mouse.down();
    await card.set(states({ temperature_control: "off" }));
    await page.mouse.up();
    expect((await card.calls()).map((call) => call.service)).toEqual(["switch.turn_off"]);
    expect(await card.events()).toEqual([]);
    // the next tap goes by what it shows now
    await card.get("[role='switch']").press("Enter");
    expect((await card.calls()).map((call) => call.service)).toEqual(["switch.turn_on"]);
  });
}

test("preset", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await card.get("select").selectOption("my-blend");
  expect(await card.calls()).toEqual([
    { service: "select.select_option", data: { entity_id: id("temperature_preset"), option: "my-blend" } },
  ]);
});

test("LED color", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await expect(card.get("[data-act='led']")).toHaveValue("#0080ff");
  await card.get("[data-act='led']").fill("#ff8000");
  expect(await card.calls()).toEqual([{ service: "light.turn_on", data: { entity_id: id("led"), rgb_color: [255, 128, 0] } }]);
});

test("battery opens its history", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await card.get("[data-act='more']").click();
  expect(await card.events()).toEqual([{ type: "hass-more-info", detail: { entityId: id("battery_percent") } }]);
});

test("several taps on the target become one command", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("ember-card", {}, hass());
  for (const dir of [1, 1, 1, -1]) await card.get(`[data-act='step'][data-dir='${dir}']`).click();
  await expect(card.get(".val")).toHaveText("56 °C");
  expect(await card.calls()).toEqual([]);
  await page.clock.runFor(1000);
  expect(await card.calls()).toEqual([{ service: "number.set_value", data: { entity_id: id("target_temp"), value: 56 } }]);
});

test("a preset replaces a target that is not sent yet", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("ember-card", {}, hass());
  await card.get("[data-dir='1']").click();
  await card.get("select").selectOption("coffee");
  await page.clock.runFor(1000);
  expect((await card.calls()).map((call) => call.service)).toEqual(["select.select_option"]);
  await expect(card.get(".val")).toHaveText("55 °C");
});

const unit = (state, attributes) => ({ target_temp: { state, attributes } });
for (const [name, config, changes, value] of [
  ["half a degree Celsius", {}, {}, 55.5],
  ["one degree Fahrenheit", {}, unit(130, { unit_of_measurement: "°F", min: 120, max: 145 }), 131],
  ["the fine step of the entity", {}, unit(55, { step: 0.1 }), 55.1],
  ["the step from the config", { target_step: 2 }, unit(54, {}), 56],
  ["no further than the highest value", { target_step: 5 }, unit(62, {}), 63],
]) {
  test(`target step: ${name}`, async ({ card, page }) => {
    await page.clock.install();
    await card.mount("ember-card", config, hass(changes));
    await card.get("[data-dir='1']").click();
    await page.clock.runFor(1000);
    expect((await card.calls()).map((call) => call.data.value)).toEqual([value]);
  });
}

test("the target stops at its limits", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  for (const [state, down, up] of [[49, false, true], [55, true, true], [63, true, false]]) {
    await card.set(states({ target_temp: { state } }));
    await expect(card.get("[data-dir='-1']")).toBeEnabled({ enabled: down });
    await expect(card.get("[data-dir='1']")).toBeEnabled({ enabled: up });
  }
});

test("two devices in use do not mix", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("ember-card", {}, hass({}, AWAKE));
  const cup = (selector) => card.get(".dev", { hasText: "Demo cup" }).locator(selector);
  await cup("[data-act='toggle']").click();
  await cup("select").selectOption("coffee");
  await cup("[data-act='led']").fill("#ff0000");
  await cup("[data-dir='-1']").click();
  await page.clock.runFor(1000);
  expect((await card.calls()).map((call) => call.data.entity_id)).toEqual(
    ["temperature_control", "temperature_preset", "led", "target_temp"].map((key) => id(key, "cup"))
  );
  const mug = card.get(".dev", { hasText: "Demo mug" });
  await expect(mug.locator(".val")).toHaveText("55 °C");
  await expect(mug.locator("select")).toHaveValue("latte");
});

test("row: tap, keys and hold run the actions of the config", async ({ card, page }) => {
  await page.clock.install();
  const config = { mode: "row", tap_action: { action: "navigate", navigation_path: "/mugs" }, hold_action: { action: "more-info" } };
  await card.mount("ember-card", config, hass());
  const row = card.get("[data-tap]");
  const name = card.get(".r-name");
  const ran = async () => (await card.events()).map(({ type, detail }) => [type, detail.action, detail.config.entity]);
  const tap = [["hass-action", "tap", id("current_temp")]];

  await name.click();
  const [{ detail }] = await card.events();
  expect(detail).toMatchObject({ action: "tap", config: { ...config, entity: id("current_temp") } });
  for (const key of ["Enter", "Space"]) {
    await row.press(key);
    expect(await ran()).toEqual(tap);
  }

  await name.hover();
  await page.mouse.down();
  await page.clock.runFor(600);
  await page.mouse.up();
  expect(await ran()).toEqual([["hass-action", "hold", id("current_temp")]]);
  await name.click();
  await page.clock.runFor(600);
  expect(await ran()).toEqual(tap);
  expect(await card.calls()).toEqual([]);
});

test("row: a tap shows more info unless the config says otherwise", async ({ card }) => {
  await card.mount("ember-card", { mode: "row" }, hass());
  await card.get(".r-name").click();
  const [{ detail }] = await card.events();
  expect(detail.config.tap_action).toEqual({ action: "more-info" });
});
