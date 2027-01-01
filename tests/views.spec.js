// What the card shows and offers in each state and with each option.
const { test, expect } = require("card-tests");
const { ASLEEP, AWAKE, hass, id, states } = require("./mugs");

const offered = (card) =>
  card.get("[data-act]:not([disabled])").evaluateAll((all) => [...new Set(all.map((el) => el.dataset.act))].sort());
const EVERYTHING = ["led", "more", "preset", "step", "toggle"];

const STATES = ["standby", "empty", "filling", "cold_no_control", "cooling", "heating", "perfect", "warm_no_control", "unknown"];
for (const mode of ["full", "row"]) {
  test(`${mode}: every state has a text of its own and can be operated`, async ({ card }) => {
    await card.mount("ember-card", { mode }, hass({}, null));
    const texts = new Set();
    for (const state of STATES) {
      await card.set(states({ state }));
      const text = await card.get(mode === "row" ? ".t-line" : ".text").innerText();
      expect(text).not.toContain(state);
      texts.add(text);
      expect(await offered(card)).toEqual(mode === "row" ? ["toggle"] : EVERYTHING);
    }
    expect(texts.size).toBe(STATES.length);
  });

  test(`${mode}: fits into a narrow column`, async ({ card }) => {
    const long = { devices: { mug: { name: "A demo mug with quite a long name" }, cup: { name: "Another demo mug with a long name" } } };
    await card.mount("ember-card", { mode }, { ...hass({ battery_percent: 100 }, AWAKE), ...long });
    await card.expectFits();
    await card.set(states(ASLEEP));
    await card.expectFits();
  });

  test(`${mode}: readings that are missing leave no gap in the text`, async ({ card }) => {
    await card.mount("ember-card", { mode }, hass({}, null));
    for (const key of Object.keys(AWAKE).filter((k) => k !== "state")) {
      await card.set(states({ [key]: "unknown" }));
    }
    await card.set(Object.fromEntries(Object.keys(AWAKE).filter((k) => k !== "state").map((key) => [id(key), null])));
    await expect(card.get(mode === "row" ? ".r-name" : ".name")).toHaveText("Demo mug");
    expect(await offered(card)).toEqual([]);
  });
}

test("the temperature is the headline, without one it is the state", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  await expect(card.get(".status")).toHaveText("51.5 °C");
  await card.set(states({ state: "empty" }));
  await expect(card.get(".status")).not.toContainText("°C");
});

test("without keep warm there is no preset and no target", async ({ card }) => {
  await card.mount("ember-card", {}, hass({ temperature_control: "off" }));
  expect(await offered(card)).toEqual(["led", "more", "toggle"]);
});

test("a target of its own belongs to no preset", async ({ card }) => {
  await card.mount("ember-card", {}, hass({ temperature_preset: "unknown" }));
  await expect(card.get("select")).toHaveValue("");
  await card.set(states({ temperature_preset: "coffee" }));
  await expect(card.get("select")).toHaveValue("coffee");
  await expect(card.get("option")).toHaveCount(3);
});

test("row: shows the target only while it differs", async ({ card }) => {
  await card.mount("ember-card", { mode: "row" }, hass());
  await expect(card.get(".t-temp")).toHaveText("51.5 °C → 55 °C");
  await card.set(states({ current_temp: 55 }));
  await expect(card.get(".t-temp")).toHaveText("55 °C");
  await card.set(states({ current_temp: 51.5, temperature_control: "off" }));
  await expect(card.get(".t-temp")).toHaveText("51.5 °C");
});

test("row: only for devices in use, with none it takes no room", async ({ card }) => {
  await card.mount("ember-card", { mode: "row" }, hass());
  await expect(card.get(".r-name")).toHaveText(["Demo mug"]);
  await card.set(states(AWAKE, "cup"));
  await expect(card.get(".r-name")).toHaveText(["Demo cup", "Demo mug"]);
  await card.set({ ...states(ASLEEP), ...states(ASLEEP, "cup") });
  await expect(card.page.locator("ember-card")).toBeHidden();
  await card.set(states(AWAKE));
  await expect(card.page.locator("ember-card")).toBeVisible();
});

test("battery: warns when low, calm when full", async ({ card }) => {
  await card.mount("ember-card", {}, hass({}, null));
  for (const [state, battery_charging, badge] of [
    [60, false, []], [20, false, ["bat-low"]], [10, false, ["bat-crit"]], [10, true, ["bat-charging"]], [100, true, []],
  ]) {
    await card.set(states({ battery_percent: { state, attributes: { battery_charging } } }));
    const shown = await card.get(".badge").evaluateAll((all) => all.map((el) => el.classList[1]));
    expect(shown, `${state} % ${battery_charging ? "charging" : ""}`).toEqual(badge);
    await expect(card.get("[data-act='more']")).toHaveText(`${state} %`);
  }
  await card.expectRest();
  // the coaster alone tells it too
  await card.set(states({ battery_percent: { state: 50, attributes: { battery_charging: false } }, power: "on" }));
  await expect(card.get(".badge")).toHaveClass(/bat-charging/);
});

test("asleep: a short row without controls", async ({ card }) => {
  await card.mount("ember-card", {}, hass(ASLEEP));
  await expect(card.get(".row .r-name")).toHaveText(["Demo cup", "Demo mug"]);
  await expect(card.get(".dev")).toHaveCount(0);
  expect(await offered(card)).toEqual([]);
});

const at = Date.UTC(2020, 1, 21, 12);
for (const [name, ws] of [
  ["history", { "history/history_during_period": { [id("battery_percent", "cup")]: [{ s: "42", lu: at / 1000 }, { s: "unavailable", lu: at / 1000 + 60 }] } }],
  ["statistics", { "history/history_during_period": {}, "recorder/statistics_during_period": { [id("battery_percent", "cup")]: [{ mean: 42, end: at }] } }],
]) {
  test(`asleep: the last battery level comes from the ${name}`, async ({ card }) => {
    await card.answer({ ws });
    await card.mount("ember-card", {}, hass());
    await expect(card.get(".row .bat")).toContainText("42 %");
    await expect(card.get(".row .bat")).toContainText("2020");
    await card.set(states(AWAKE, "cup"));
    await expect(card.get(".row")).toHaveCount(0);
  });
}

test("options: which devices", async ({ card }) => {
  for (const [config, data, expected] of [
    [{}, hass(), ["Demo mug", "Demo cup"]],
    [{ devices: ["cup"] }, hass(), ["Demo cup"]],
    [{ devices: ["mug", "cup"] }, hass({}, AWAKE), ["Demo mug", "Demo cup"]],
    [{ show_sleeping: false }, hass(), ["Demo mug"]],
    [{ hide_sleeping: true }, hass(), ["Demo mug"]],
    [{ compact_empty: true }, hass({ state: "empty" }, AWAKE), ["Demo cup", "Demo mug"]],
  ]) {
    await card.mount("ember-card", config, data);
    await expect(card.get(":is(.name, .r-name)"), JSON.stringify(config)).toHaveText(expected);
  }
  await card.mount("ember-card", { show_sleeping: false }, hass(ASLEEP));
  await expect(card.get("ha-card")).toBeHidden();
});

test("options: an empty device as a short row", async ({ card }) => {
  await card.mount("ember-card", { compact_empty: true }, hass({ state: "empty" }, null));
  expect(await offered(card)).toEqual(["more"]);
  await card.set(states({ state: "filling" }));
  expect(await offered(card)).toEqual(EVERYTHING);
});

const PARTS = { picture: ".pic", level: ".bar", keep_warm: ".power", target: ".stepper", presets: "select", battery: "[data-act='more']", led: "[data-act='led']" };
test("options: every part can be hidden", async ({ card }) => {
  for (const [part, selector] of [["none", null], ...Object.entries(PARTS)]) {
    await card.mount("ember-card", { hide: [part] }, hass({}, null));
    for (const other of Object.values(PARTS)) await expect(card.get(other), `${part}: ${other}`).toHaveCount(other === selector ? 0 : 1);
  }
});

test("options: a title, shown as it was typed", async ({ card }) => {
  await card.mount("ember-card", { title: "Mugs <b>& more</b>" }, hass());
  await expect(card.get(".title")).toHaveText("Mugs <b>& more</b>");
});

test("no device: says so until there is one", async ({ card }) => {
  const { entities, ...rest } = hass();
  await card.mount("ember-card", {}, rest);
  await expect(card.get(".note")).toBeVisible();
  await card.page.locator("ember-card").evaluate((el, added) => void (el.hass = { ...el._hass, entities: added }), entities);
  await expect(card.get(".note")).toHaveCount(0);
  await expect(card.get(".name")).toHaveText("Demo mug");
});

test("editor: every field has a label, an unknown mode is refused", async ({ card }) => {
  await card.mount("ember-card", {}, hass());
  const raw = await card.page.locator("ember-card").evaluate((el) => {
    const { schema, computeLabel } = el.constructor.getConfigForm();
    const labels = [];
    const read = (field) => {
      labels.push(field.title ?? computeLabel(field));
      for (const option of field.selector?.select?.options ?? []) labels.push(option.label);
      field.schema?.forEach(read);
    };
    schema.forEach(read);
    return labels.filter((label) => /^(ed|mode)_/.test(label));
  });
  expect(raw).toEqual([]);
  const refused = await card.page.locator("ember-card").evaluate((el) => {
    try {
      el.setConfig({ mode: "tiny" });
    } catch (err) {
      return err.message;
    }
  });
  expect(refused).toContain("mode");
});
