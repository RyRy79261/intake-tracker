import { describe, expect, it } from "vitest";
import type { Doctor } from "@/lib/care/contract";
import { NewDoctorSchema } from "@/lib/care/contract";
import { BLANK, checkForm, formFor, formPeriod, makeCode, type DoctorForm } from "@/lib/care/form";
import { periodText } from "@/lib/care/period";

const BERLIN = "Europe/Berlin";
const NOW = Date.UTC(2027, 0, 14, 10);
const form = (over: Partial<DoctorForm> = {}): DoctorForm => ({
  ...BLANK, name: " Dr A ", email: " a@example.com ", code: "4827 1950", scope: ["bp"], from: "2027-01-12", to: "2027-01-13", ...over,
});
const doctor = (over: Partial<Doctor> = {}): Doctor => ({
  id: "1", name: "Dr A", email: "a@example.com", scope: ["bp"], dataFrom: Date.UTC(2027, 0, 11, 23), dataTo: Date.UTC(2027, 0, 13, 23),
  expiresAt: null, patientName: "", emailSubject: "", note: "", status: "active", triesLeft: 10, lastSignIn: null, ...over,
});
const request = (f: DoctorForm, was?: Doctor) => {
  const got = checkForm(f, BERLIN, was, NOW);
  if (!got.ok) throw new Error(got.text);
  return got.request;
};
const field = (f: DoctorForm, was?: Doctor) => {
  const got = checkForm(f, BERLIN, was, NOW);
  return got.ok ? null : got.field;
};

describe("the form", () => {
  it("turns days into the first moment and the moment after the last day", () => {
    expect(request(form({ ends: "2027-01-14" }))).toEqual({
      name: "Dr A", email: "a@example.com", code: "4827 1950", scope: ["bp"],
      dataFrom: Date.UTC(2027, 0, 11, 23), dataTo: Date.UTC(2027, 0, 13, 23), expiresAt: Date.UTC(2027, 0, 14, 23), patientName: "", emailSubject: "", note: "",
    });
    expect(request(form({ from: "", to: "" }))).toMatchObject({ dataFrom: 0, dataTo: null, expiresAt: null });
  });

  it("covers 23 and 25 hours on the days the clock changes", () => {
    const hours = (day: string) => {
      const { dataFrom, dataTo } = formPeriod({ from: day, to: day }, BERLIN);
      return (dataTo! - dataFrom) / 3_600_000;
    };
    expect(hours("2027-03-28")).toBe(23);
    expect(hours("2027-10-31")).toBe(25);
  });

  it("says what is wrong, one thing at a time, and accepts only what the server accepts", () => {
    expect(field(form({ name: " " }))).toBe("name");
    expect(field(form({ email: "a@b" }))).toBe("email");
    for (const code of ["", "12-34 5", "abc!def"]) expect(field(form({ code })), code).toBe("code");
    expect(field(form({ ends: "2027-01-13" }))).toBe("ends");
    expect(field(form({ to: "2027-01-11" }))).toBe("to");
    expect(field(form({ scope: [] }))).toBe("scope");
    expect(NewDoctorSchema.safeParse(request(form())).success).toBe(true);
  });
});

describe("editing", () => {
  it("shows the days it was given and changes nothing by itself", () => {
    const was = doctor({ expiresAt: Date.UTC(2027, 0, 20, 23) });
    expect(formFor(was, BERLIN, NOW)).toEqual({ ...form({ name: "Dr A", email: "a@example.com", code: "" }), ends: "2027-01-20" });
    const { code: _none, ...same } = { ...request(formFor(was, BERLIN, NOW), was), code: undefined };
    expect(same).toMatchObject({ dataFrom: was.dataFrom, dataTo: was.dataTo, expiresAt: was.expiresAt });
  });

  it("keeps the period when it is edited from another time zone", () => {
    const was = doctor();
    for (const zone of ["America/New_York", "UTC", "Asia/Tokyo", "Africa/Johannesburg"]) {
      const f = formFor(was, zone, NOW);
      expect([f.from, f.to], zone).toEqual(["2027-01-12", "2027-01-13"]);
      expect(formPeriod(f, zone, was)).toEqual({ dataFrom: was.dataFrom, dataTo: was.dataTo });
      expect(periodText(was, zone)).toBe("12 Jan 2027 to 13 Jan 2027");
    }
  });

  it("needs a new code for a revoked or locked access, and a new end date for an ended one", () => {
    expect(field(form({ code: "" }), doctor())).toBeNull();
    expect(field(form({ code: "" }), doctor({ status: "revoked" }))).toBe("code");
    expect(field(form({ code: "" }), doctor({ status: "locked" }))).toBe("code");
    const ended = doctor({ status: "ended", expiresAt: NOW - 1 });
    expect(formFor(ended, BERLIN, NOW).ends).toBe("");
  });
});

it("writes a period the way people say it", () => {
  const { dataFrom, dataTo } = doctor();
  expect(periodText({ dataFrom, dataTo: dataFrom + 24 * 3_600_000 }, BERLIN)).toBe("12 Jan 2027");
  expect(periodText({ dataFrom, dataTo: null }, BERLIN)).toBe("12 Jan 2027 to now");
  expect(periodText({ dataFrom: 0, dataTo }, BERLIN)).toBe("The start to 13 Jan 2027");
  expect(periodText({ dataFrom: 0, dataTo: null }, BERLIN)).toBe("All dates");
});

it("makes codes of eight digits, not the same one twice", () => {
  const codes = Array.from({ length: 50 }, makeCode);
  for (const code of codes) expect(code).toMatch(/^\d{4} \d{4}$/);
  expect(new Set(codes).size).toBe(50);
});
