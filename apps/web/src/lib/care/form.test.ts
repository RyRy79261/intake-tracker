import { describe, expect, it, vi } from "vitest";
import type { Doctor } from "@/lib/care/contract";
import { isWeakCode, NewDoctorSchema } from "@/lib/care/contract";
import { BLANK, checkForm, formFor, formPeriod, makeCode, zoneOf, type DoctorForm } from "@/lib/care/form";
import { periodText } from "@/lib/care/period";

const BERLIN = "Europe/Berlin";
const NOW = Date.UTC(2027, 0, 14, 10);
const form = (over: Partial<DoctorForm> = {}): DoctorForm => ({
  ...BLANK, name: " Dr A ", email: " a@example.com ", code: "4827 1950", scope: ["bp"], patientName: " Sam ", from: "2027-01-12", to: "2027-01-13", ...over,
});
const doctor = (over: Partial<Doctor> = {}): Doctor => ({
  id: "1", name: "Dr A", email: "a@example.com", scope: ["bp"], dataFrom: Date.UTC(2027, 0, 11, 23), dataTo: Date.UTC(2027, 0, 13, 23),
  expiresAt: null, patientName: "Sam", emailSubject: "", note: "", status: "active", triesLeft: 10, lastSignIn: null, lastInvite: null, ...over,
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
      dataFrom: Date.UTC(2027, 0, 11, 23), dataTo: Date.UTC(2027, 0, 13, 23), expiresAt: Date.UTC(2027, 0, 14, 23), patientName: "Sam", emailSubject: "", note: "", emailCode: true, zone: BERLIN,
    });
    expect(request(form({ emailCode: false }))).toMatchObject({ emailCode: false });
    expect(request(form({ from: "", to: "" }))).toMatchObject({ dataFrom: 0, dataTo: null, expiresAt: null });
  });

  it("covers 23 and 25 hours on the days the clock changes", () => {
    const hours = (day: string) => {
      const { dataFrom, dataTo } = formPeriod({ from: day, fromTime: "", to: day, toTime: "" }, BERLIN);
      return (dataTo! - dataFrom) / 3_600_000;
    };
    expect(hours("2027-03-28")).toBe(23);
    expect(hours("2027-10-31")).toBe(25);
  });

  it("says what is wrong, one thing at a time, and accepts only what the server accepts", () => {
    expect(field(form({ name: " " }))).toBe("name");
    expect(field(form({ email: "a@b" }))).toBe("email");
    expect(field(form({ patientName: " " }))).toBe("patientName");
    for (const code of ["", "12-34 5", "river 22", "1111 1111"]) expect(field(form({ code })), code).toBe("code");
    expect(field(form({ ends: "2027-01-13" }))).toBe("ends");
    expect(field(form({ to: "2027-01-11" }))).toBe("to");
    expect(field(form({ scope: [] }))).toBe("scope");
    expect(NewDoctorSchema.safeParse(request(form())).success).toBe(true);
  });
});

describe("times", () => {
  it("start, end and stop the access at a time of the day", () => {
    expect(request(form({ fromTime: "08:00", toTime: "12:00", ends: "2027-01-14", endsTime: "18:30" }))).toMatchObject({
      dataFrom: Date.UTC(2027, 0, 12, 7), dataTo: Date.UTC(2027, 0, 13, 11), expiresAt: Date.UTC(2027, 0, 14, 17, 30), zone: BERLIN,
    });
  });

  it("need a day, exist on it, and end after they start", () => {
    expect(field(form({ from: "", fromTime: "08:00" }))).toBe("from");
    expect(field(form({ endsTime: "08:00" }))).toBe("ends");
    expect(field(form({ from: "2027-03-28", fromTime: "02:30", to: "" }))).toBe("from");
    expect(field(form({ to: "2027-01-12", fromTime: "12:00", toTime: "12:00" }))).toBe("to");
    expect(field(form({ ends: "2027-01-14", endsTime: "10:00" }))).toBe("ends");
    expect(formPeriod(form({ to: "2027-03-28", toTime: "02:30" }), BERLIN).dataTo).toBe(0);
  });

  it("stay as they were given when they are edited somewhere else", () => {
    const was = doctor({ dataFrom: Date.UTC(2027, 0, 12, 7), expiresAt: Date.UTC(2027, 0, 20, 11), zone: BERLIN });
    const f = formFor(was, "Asia/Tokyo", NOW);
    expect(f).toMatchObject({ from: "2027-01-12", fromTime: "08:00", to: "2027-01-13", toTime: "", ends: "2027-01-20", endsTime: "12:00" });
    expect(zoneOf(was, "Asia/Tokyo")).toBe(BERLIN);
    expect(request({ ...f, toTime: "09:00" }, was)).toMatchObject({ dataFrom: was.dataFrom, dataTo: Date.UTC(2027, 0, 13, 8), expiresAt: was.expiresAt, zone: BERLIN });
  });
});

it("keeps old whole-day limits without a zone when only the last day of access changes", () => {
  const was = doctor({ zone: null });
  const f = formFor(was, BERLIN, NOW);
  expect(request({ ...f, ends: "2027-02-01" }, was).zone).toBeNull();
  expect(request({ ...f, ends: "2027-02-01", endsTime: "12:00" }, was).zone).toBe(BERLIN);
});

describe("editing", () => {
  it("shows the days it was given and changes nothing by itself", () => {
    const was = doctor({ expiresAt: Date.UTC(2027, 0, 20, 23) });
    expect(formFor(was, BERLIN, NOW)).toEqual({ ...form({ name: "Dr A", email: "a@example.com", code: "", patientName: "Sam" }), ends: "2027-01-20" });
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
  for (const code of codes) expect(code).toMatch(/^\d{8}$/);
  expect(new Set(codes).size).toBe(50);
});

it("turns away codes that are easy to guess, and never makes one", () => {
  const weak = ["11111111", "1111 1112", "AAAAaa", "12345678", "87654321", "7890123", "12-34-56", "112233", "abcdef", "abc123", "12345679", "12121212", "482482", "1234 1234", "48274827", "9191 9191"];
  for (const code of weak) expect(isWeakCode(code), code).toBe(true);
  for (const code of ["4827 1950", "river 22", "brandnew1", "another1", "19 05 83", "Grüße77"]) expect(isWeakCode(code), code).toBe(false);
  for (let i = 0; i < 5000; i++) expect(isWeakCode(makeCode())).toBe(false);
});

it("makes another code when the digits come out easy to guess", () => {
  const random = vi.spyOn(crypto, "getRandomValues");
  const give = (...digits: number[]) => random.mockImplementationOnce((bytes) => { (bytes as Uint8Array).fill(255).set(digits); return bytes; });
  give(1, 2, 3, 4, 5, 6, 7, 8);
  give(4, 8, 2, 7, 1, 9, 5, 0);
  expect(makeCode()).toBe("48271950");
  random.mockRestore();
});
