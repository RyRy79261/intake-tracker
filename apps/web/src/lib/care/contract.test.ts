import { describe, expect, it } from "vitest";
import { CodeSchema, NewDoctorSchema, normalCode, showCode } from "@/lib/care/contract";
import { metricNames } from "@/lib/care/metrics";

describe("the code", () => {
  it("ignores capitals, spaces and every kind of dash", () => {
    for (const code of ["River 22", "river-22", "RIVER–22", " r i v e r 2 2 "]) expect(normalCode(code)).toBe("river22");
  });
  it("has eight digits, with or without the dash", () => {
    for (const ok of ["4827 1950", "4827-1950", "48271950"]) expect(CodeSchema.safeParse(ok).success, ok).toBe(true);
    for (const bad of ["", "4827195", "482719501", "river 22", "4827_1950"]) expect(CodeSchema.safeParse(bad).success, bad).toBe(false);
    expect(showCode("48271950")).toBe("4827-1950");
    expect(showCode("4827 1950")).toBe("4827-1950");
  });
});

describe("a new doctor", () => {
  const ok = { name: " Dr A ", email: " a@example.com ", code: "48271950", scope: ["journal", "water", "journal"], dataFrom: 0, dataTo: null, expiresAt: null };
  it("is trimmed and put in the app's order", () => {
    expect(NewDoctorSchema.parse(ok)).toMatchObject({ name: "Dr A", email: "a@example.com", scope: ["water", "journal"] });
  });
  it("cannot be given something that is not a metric", () => {
    for (const scope of [[], ["prescriptions"], ["water", "notes"]]) expect(NewDoctorSchema.safeParse({ ...ok, scope }).success).toBe(false);
  });
});

it("lists metrics by name", () => {
  expect(metricNames(["journal"])).toBe("Journal");
  expect(metricNames(["journal", "bp", "hr"])).toBe("Blood pressure, Heart rate and Journal");
});
