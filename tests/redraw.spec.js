// The card stays calm while the states change.
const { test, expect } = require("card-tests");
const { ASLEEP, AWAKE, hass, id, states } = require("./mugs");

const SIP = states({ current_temp: 52, liquid_level: 70, battery_percent: 59, state: "perfect" });
const CHARGING = states({ battery_percent: { state: 61, attributes: { battery_charging: true } }, power: "on" });
const OFF = states({ temperature_control: "off" });
const EMPTY = states({ liquid_level: 0, state: "empty" });

test("full: new values update the elements instead of building them anew", async ({ card }) => {
  await card.mount("ember-card", { title: "Mugs" }, hass());
  await card.expectKept("*", SIP);
  await card.expectKept("*", CHARGING);
  await card.expectKept("*", states({ target_temp: 57, temperature_preset: "coffee", led: { attributes: { rgb_color: [255, 0, 0] } } }));
  await card.expectKept(".head *, .extras, .extras *, .row *", OFF);
  await card.expectKept("*", states({ temperature_control: "on" }));
  await card.expectKept(".title, .list, .dev, .rest, .row, .row *", EMPTY);
});

test("full: a device that wakes up or falls asleep leaves the other one alone", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await card.expectKept(".list, .dev, .dev *", states(AWAKE, "cup"));
  await expect(card.get(".dev")).toHaveCount(2);
  const mug = ".dev:last-child, .dev:last-child *";
  await card.expectKept(mug, states(ASLEEP, "cup"));
  await expect(card.get(".dev")).toHaveCount(1);
});

test("row: new values update the elements instead of building them anew", async ({ card }) => {
  await card.mount("ember-card", { mode: "row" }, hass());
  await card.expectKept("*", SIP);
  await card.expectKept("*", CHARGING);
  await card.expectKept("*", OFF);
  await card.expectKept(".tile, .t-in, .r-name, .t-line, .t-line [style], .power, .power *", EMPTY);
  await card.expectKept(".tile, .tile *", states(AWAKE, "cup"));
});

for (const mode of ["full", "row"]) {
  test(`${mode}: keep warm does not move`, async ({ card }) => {
    await card.mount("ember-card", { mode }, hass({}, null));
    await card.expectStill(".power", SIP, CHARGING, OFF, states({ state: "cooling" }));
  });

  test(`${mode}: other devices do not matter`, async ({ card }) => {
    await card.mount("ember-card", { mode }, hass());
    await card.expectUntouched({ "light.other": "on" });
  });
}

test("the focus stays and the card goes on", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  for (const selector of ["select", "[data-act='led']", "[data-dir='1']", "[data-act='toggle']"]) {
    await card.get(selector).focus();
    await card.set(states({ current_temp: 50 }));
    await expect(card.get(".status")).toHaveText("50 °C");
    await card.set(states({ current_temp: 51 }));
    await expect(card.get(".status")).toHaveText("51 °C");
    await expect(card.get(selector)).toBeFocused();
  }
});

// A color is being picked: the picker is open and nothing is chosen yet.
const openPicker = (color) =>
  color.evaluate((el) => {
    el.focus();
    el.value = "#112233";
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  });

test("new states do not take the color out of an open picker", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  const color = card.get("[data-act='led']");
  await openPicker(color);
  await card.set(states({ current_temp: 50 }));
  await expect(color).toHaveValue("#112233");
  expect(await card.calls()).toEqual([]);
  // closed without a choice
  await color.blur();
  await expect(color).toHaveValue("#0080ff");
});

test("a device that falls asleep closes its color picker", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await openPicker(card.get("[data-act='led']"));
  await card.set(states(ASLEEP));
  await expect(card.get(".row .r-name")).toHaveText(["Demo cup", "Demo mug"]);
  await card.set(states(AWAKE));
  await expect(card.get("[data-act='led']")).toHaveValue("#0080ff");
});

test("a new name shows at once", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await card.page.locator("ember-card").evaluate((el) => {
    el.hass = { ...el._hass, devices: { ...el._hass.devices, mug: { name: "Demo mug", name_by_user: "My mug" } } };
  });
  await expect(card.get(".name")).toHaveText("My mug");
});

test("what card-mod adds to the card stays", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await card.get("ha-card").evaluate((el) => el.append(document.createElement("card-mod")));
  await card.expectKept("card-mod", SIP);
});
