import fixture from "./products.fixture.json";
import { normalizeSpecs } from "../specs";
import type { BuildPart, Property, Slot } from "../types";

export type FixtureKey = keyof typeof fixture;
export const specsOf = (slot: Slot, key: FixtureKey) =>
  normalizeSpecs(slot, fixture[key].properties as Property[], fixture[key].name);

export function part(slot: Slot, key: FixtureKey, quantity = 1): BuildPart {
  return {
    uid: `${slot}-${key}`,
    slot,
    productId: Object.keys(fixture).indexOf(key) + 1,
    name: fixture[key].name,
    image: null,
    price: 1000,
    shopCount: 3,
    specs: specsOf(slot, key),
    quantity,
    addedBy: "user",
    addedAt: "2026-12-01T00:00:00Z",
  };
}
