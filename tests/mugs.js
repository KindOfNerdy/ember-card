// Two made-up devices as the Ember Mug integration describes them: a mug in use and a cup that is asleep.
const DOMAIN = {
  temperature_control: "switch", target_temp: "number", temperature_preset: "select", led: "light", power: "binary_sensor",
};
// Entity id by device and translation key
const id = (key, dev = "mug") => `${DOMAIN[key] || "sensor"}.demo_${dev}_${key}`;
// { state: "empty" } -> { "sensor.demo_mug_state": "empty" }
const states = (changes, dev) => Object.fromEntries(Object.entries(changes).map(([key, value]) => [id(key, dev), value]));

const AWAKE = {
  state: "heating",
  current_temp: { state: 51.5, attributes: { unit_of_measurement: "°C" } },
  target_temp: { state: 55, attributes: { unit_of_measurement: "°C", min: 49, max: 63, step: 1 } },
  temperature_control: "on",
  temperature_preset: { state: "latte", attributes: { options: ["latte", "coffee", "my-blend"] } },
  liquid_level: 80,
  battery_percent: { state: 60, attributes: { battery_charging: false } },
  power: "off",
  led: { state: "on", attributes: { rgb_color: [0, 128, 255] } },
};
// Asleep, every entity is unavailable and loses what the integration told about it.
const ASLEEP = Object.fromEntries(
  Object.keys(AWAKE).map((key) => [
    key,
    { state: "unavailable", attributes: { rgb_color: undefined, battery_charging: undefined } },
  ])
);

const full = (key, value) => {
  const own = value !== null && typeof value === "object" ? value : { state: value };
  return { ...own, attributes: { ...AWAKE[key]?.attributes, ...own.attributes } };
};
const device = (dev, all) => states(Object.fromEntries(Object.entries(all).map(([key, value]) => [key, full(key, value)])), dev);

// The mug with `changes`, next to it the cup: asleep unless told otherwise, null for none.
const hass = (changes = {}, cup = {}) => {
  const devices = { mug: { name: "Demo mug", model: "Ember Mug 2" } };
  if (cup) devices.cup = { name: "Demo cup", model: "Ember Cup" };
  return {
    states: { ...device("mug", { ...AWAKE, ...changes }), ...(cup && device("cup", { ...ASLEEP, ...cup })) },
    entities: Object.fromEntries(
      Object.keys(devices).flatMap((dev) =>
        Object.keys(AWAKE).map((key) => [id(key, dev), { platform: "ember_mug", device_id: dev, translation_key: key }])
      )
    ),
    devices,
  };
};

module.exports = { ASLEEP, AWAKE, hass, id, states };
