import { describe, expect, it, vi } from "vitest";
import api from "./api";
import { updateSlotPrices } from "./courtService";

vi.mock("./api", () => ({ default: { patch: vi.fn(() => Promise.resolve({})) } }));

describe("updateSlotPrices", () => {
  it("gửi PATCH /courts/{id}/slot-prices với body là mảng (spec 2.15)", async () => {
    const prices = [{ time_slot_id: 1, base_price: 140000 }];
    await updateSlotPrices(101, prices);
    expect(api.patch).toHaveBeenCalledWith("/courts/101/slot-prices", prices);
  });
});
