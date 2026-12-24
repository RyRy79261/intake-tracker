import { describe, expect, it } from "vitest";
import { bytesOf, codes, fixture, named, open, ready, refused, samples, wall } from "./help";
import { dcm, dicomFile, joined, makeEdf, makeIshne, makeIshneBeats, type Dcm } from "./make";

const ECG = { label: "ECG", n: 100, value: (r: number, i: number) => r * 100 + i };

describe("EDF and BDF", () => {
  it("leaves pauses empty and starts each stretch where the file says", async () => {
    const onsets = [0, 1, 2, 10.5, 11.5, 100, 101, 102];
    const recording = await ready(named("gap.edf", makeEdf({ plus: "D", onsets, signals: [ECG] })));
    const [channel] = recording.info.channels;
    expect(channel!.runs).toEqual([
      { startSec: 0, count: 300, rate: 100 }, { startSec: 10.5, count: 200, rate: 100 }, { startSec: 100, count: 300, rate: 100 },
    ]);
    expect(recording.info.durationSec).toBe(103);
    expect(recording.info.canShowGaps).toBe(true);
    // Across the pause: two blocks, never one that hides it.
    const blocks = await recording.read("ECG", 2.9, 10.6);
    expect(blocks.map((b) => [b.startSec, b.values.length])).toEqual([[2.9, 10], [10.5, 10]]);
    expect([...blocks[1]!.values]).toEqual(Array.from({ length: 10 }, (_, i) => 300 + i));
    const overview = await recording.overview("ECG");
    expect(overview.lostSec).toBeCloseTo(95, 6);
    expect(Number.isNaN(overview.min[Math.round(50 / overview.cellSec)]!)).toBe(true);
  });

  it("finds every pause of a long file", async () => {
    let at = 0;
    const pauses = new Set([37, 38, 1500, 2999]);
    const onsets = Array.from({ length: 3000 }, (_, r) => { if (r) at += 1 + (pauses.has(r) ? 7 : 0); return at; });
    const { info } = await ready(named("many.edf", makeEdf({ plus: "D", onsets, signals: [{ ...ECG, n: 50 }] })));
    expect(info.channels[0]!.runs.map((run) => Math.round(run.startSec * 1000) / 1000)).toEqual([0, 44, 52, 1521, 3027]);
  });

  it("takes the fraction of a second at which the first record starts", async () => {
    const { info } = await ready(named("late.edf", makeEdf({ plus: "C", onsets: [0.25, 1.25], signals: [ECG] })));
    expect(wall(info.start)).toBe("2026-03-02T10:00:00.250");
    expect(info.channels[0]!.runs[0]!.startSec).toBe(0);
  });

  it("reads three-byte samples with their sign", async () => {
    const top = 8388607;
    const values = [0, 1, -1, top - 1, -top, 70000, -70000];
    const file = makeEdf({ bdf: true, onsets: [0], signals: [{ label: "ECG", n: 7, recordSec: 1, phys: [-8388608, top], dig: [-8388608, top], value: (_: number, i: number) => values[i]! } as never] });
    const recording = await ready(named("three.bdf", file));
    expect(recording.info.formatName).toBe("BDF");
    expect((await samples(recording, "ECG", 0, 7)).map(Math.round)).toEqual(values);
  });

  it("joins a held button into one press and does not double one at the end of a record", async () => {
    const held = new Set([200, 201, 202, 305]);
    const marker = { label: "Marker", unit: "", n: 1, value: (r: number) => (held.has(r) ? 1 : 0) };
    const file = makeEdf({ onsets: Array.from({ length: 400 }, (_, i) => i), signals: [ECG, marker], recording: "Startdate 02-MAR-2026 X X DEVTYPE=Faros180_TZ=+0200" });
    const recording = await ready(named("held.edf", file));
    const { markers } = await recording.marks();
    expect(markers.map((m) => [m.atSec, m.untilSec, m.doubt])).toEqual([[200, 203, null], [305, null, null]]);
    expect(recording.info.device).toBe("Bittium Faros 180");
    // The zone in the file is known to be unreliable: shown, not used.
    expect(recording.info.start).toMatchObject({ offsetMin: null, zoneHint: "+0200", doubt: expect.stringContaining("battery") as string });
  });

  it("collects marks on the way when the outline is drawn first", async () => {
    const file = makeEdf({ plus: "C", onsets: [0, 1, 2, 3], signals: [ECG], notes: (r) => (r === 2 ? ["+2.5\x141.5\x14", "+2.25\x150.5\x14Patient event\x14"] : []) });
    const one = await ready(named("a.edf", file));
    await one.overview("ECG");
    const two = await ready(named("a.edf", file));
    expect(await one.marks()).toEqual(await two.marks());
    expect((await one.marks()).markers.map((m) => [m.kind, m.atSec, m.untilSec, m.text])).toEqual([["button", 2.25, 2.75, "Patient event"], ["comment", 2.5, null, "1.5"]]);
  });

  it("opens what is there when a file is cut off or was never finished", async () => {
    const whole = makeEdf({ onsets: [0, 1, 2, 3], signals: [ECG] });
    const cut = await ready(named("cut.edf", whole.slice(0, whole.length - 250)));
    expect(cut.info.durationSec).toBe(2);
    expect(codes(cut)).toContain("cut-off");
    const open = await ready(named("open.edf", makeEdf({ onsets: [0, 1, 2], declared: -1, signals: [ECG] })));
    expect(open.info.durationSec).toBe(3);
    expect(codes(open)).toContain("unfinished");
  });

  it("asks when no signal is named as an EKG, and refuses when none could be one", async () => {
    const file = named("x.edf", makeEdf({ onsets: [0, 1], signals: [{ ...ECG, label: "Ch 1" }, { ...ECG, label: "Ch 2", value: (_, i) => -i }] }));
    const asked = await open(file);
    expect(asked).toMatchObject({ status: "questions", questions: [{ id: "channel", options: [{ value: "0", label: "Ch 1" }, { value: "1", label: "Ch 2" }] }] });
    expect((await ready(file, { channel: "1" })).info.mainChannel).toBe("Ch 2");
    expect((await refused(named("y.edf", makeEdf({ onsets: [0], signals: [{ ...ECG, label: "Accelerometer_X" }] })))).text).toContain("Accelerometer_X");
  });

  it("shows a loose electrode as missing, not as a flat line at the edge", async () => {
    const signal = { ...ECG, phys: [-1000, 1000] as [number, number], dig: [-1000, 1000] as [number, number], value: (r: number, i: number) => (r === 1 ? 1000 : i === 5 ? 1000 : i) };
    const recording = await ready(named("loose.edf", makeEdf({ onsets: [0, 1, 2], signals: [signal] })));
    const values = await samples(recording, "ECG", 0, 300);
    expect(values.slice(100, 200).every(Number.isNaN)).toBe(true);
    expect(values[5]).toBe(1000); // a single tall sample may be a beat
    expect((await recording.overview("ECG")).lostSec).toBeCloseTo(1, 6);
  });

  it("does not take a height for granted when the file gives no unit", async () => {
    const recording = await ready(named("none.edf", makeEdf({ onsets: [0, 1], signals: [{ ...ECG, unit: "" }] })));
    expect(recording.info.channels[0]!.scale).toBe("unknown");
    expect(codes(recording)).toContain("no-scale");
  });
});

describe("ISHNE", () => {
  const value = (frame: number, lead: number) => (frame === 7 ? -32768 : frame + lead * 1000);
  const file = makeIshne([5, 6, 12], 1000, 200, value);

  it("reads the leads, the scale, the start and missing samples", async () => {
    const recording = await ready(named("night.ecg", file));
    const { info } = recording;
    expect(info).toMatchObject({ format: "ishne", device: "test recorder", durationSec: 5, warnings: [] });
    expect(info.channels.map((c) => c.lead)).toEqual(["I", "II", "V2", "III", "aVR", "aVL", "aVF"]);
    expect(wall(info.start)).toBe("2026-03-02T22:15:30.000");
    expect(await samples(recording, "II", 5, 4)).toEqual([2512.5, 2515, NaN, 2520]);
    expect(await samples(recording, "III", 0, 1)).toEqual([2500]); // II minus I
  });

  it("adds the distance of a beat before placing it", async () => {
    const beats = makeIshneBeats(200, 50, [["N", 100], ["V", 200], ["!", 100], ["N", 100]]);
    const recording = await ready([named("night.ecg", file), named("night.ann", beats)]);
    const { beatSets, markers } = await recording.marks();
    expect([...beatSets[0]!.atSec]).toEqual([0.75, 1.75, 2.75]);
    expect([...beatSets[0]!.code].map((c) => beatSets[0]!.codes[c])).toEqual(["N", "V", "N"]);
    expect(markers).toMatchObject([{ kind: "noise", atSec: 2.25 }]);
    expect(codes(recording)).toContain("marks-uncertain");
  });

  it("notices a changed header and a cut-off end", async () => {
    const changed = file.slice();
    changed[30] = 65;
    expect(codes(await ready(named("a.ecg", changed)))).toContain("checksum");
    const cut = await ready(named("a.ecg", file.slice(0, 522 + 2000 * 2 + 1)));
    expect(codes(cut)).toContain("cut-off");
    expect(cut.info.channels[0]!.runs[0]!.count).toBe(666);
  });
});

describe("SCP", () => {
  const sections = (bytes: Uint8Array) => { const v = new DataView(bytes.buffer); return (id: number) => { for (let p = 22; ; p += 10) if (v.getUint16(p, true) === id) return { pointer: p, at: v.getUint32(p + 6, true) - 1, view: v }; }; };

  it("refuses rather than showing a strip whose average beat is missing", async () => {
    const bytes = bytesOf("example.scp").slice();
    const find = sections(bytes);
    const leads = find(3);
    if (leads.view.getUint8(leads.at + 17) & 1) {
      leads.view.setUint32(find(5).pointer + 2, 0, true);
    } else {
      bytes[leads.at + 17]! |= 1; // now it claims that a beat was taken out
      const five = find(5);
      leads.view.setUint32(five.pointer + 2, 0, true);
    }
    expect(await refused(named("x.scp", bytes))).toMatchObject({ code: "scp-packing" });
  });

  it("refuses packing it was not tested with, and warns about a wrong checksum", async () => {
    const bytes = bytesOf("example.scp").slice();
    const two = sections(bytes)(2);
    two.view.setUint16(two.at + 16, 1, true);
    expect(await refused(named("x.scp", bytes))).toMatchObject({ code: "scp-packing" });
    const other = bytesOf("example.scp").slice();
    other[0]! ^= 1;
    expect(codes(await ready(named("y.scp", other)))).toContain("checksum");
  });
});

describe("XML", () => {
  const series = (sets: string, notes = "") => `<?xml version="1.0"?>\n<!-- <series> -->\n<!DOCTYPE AnnotatedECG [<!ENTITY x "y">]>
    <h:AnnotatedECG xmlns:h="urn:hl7-org:v3"><h:component><h:series><code code="RHYTHM"/><effectiveTime><low value="20260302221500.500+0200"/></effectiveTime>${sets}${notes}
    <derivation><derivedSeries><component>${set("20260302221500.500+0200", "II", "9 9 9")}</component></derivedSeries></derivation></h:series></h:component></h:AnnotatedECG>`;
  const set = (head: string, lead: string, digits: string, step = "0.002") => `<sequenceSet><component><sequence><code code="TIME_ABSOLUTE"/><value xsi:type="GLIST_TS"><head value="${head}"/><increment value="${step}" unit="s"/></value></sequence></component>
    <component><sequence><code code="MDC_ECG_LEAD_${lead}"/><value><origin value="10" unit="uV"/><scale value="0.005" unit="mV"/><digits>${digits}</digits></value></sequence></component></sequenceSet>`;

  it("puts HL7 leads that were printed one after the other where they belong", async () => {
    const text = series(`<component>${set("20260302221500.500+0200", "II", "1 2\n3")}</component><component>${set("20260302221503.000+0200", "V1", "-4,5 40000 0.5")}</component>`);
    const recording = await ready(named("x.xml", text));
    const { info } = recording;
    expect(wall(info.start)).toBe("2026-03-02T22:15:00.500");
    expect(info.start.offsetMin).toBe(120);
    expect(info.channels.map((c) => [c.id, c.runs[0]!.startSec, c.runs[0]!.count, Math.round(c.runs[0]!.rate)])).toEqual([["II", 0, 3, 500], ["V1", 2.5, 4, 500]]);
    expect(await samples(recording, "II", 0, 3)).toEqual([15, 20, 25]);
    expect(await samples(recording, "V1", 0, 4)).toEqual([-10, 35, 200010, 12.5]);
  });

  it("reads UTF-16 and numbers split between two pieces of the file", async () => {
    const digits = Array.from({ length: 200000 }, (_, i) => (i % 2000) - 1000).join(" ");
    const text = series(`<component>${set("20260302221500", "II", digits)}</component>`).replace('version="1.0"', 'version="1.0" encoding="UTF-16"');
    const wide = new Uint8Array(new Uint16Array([0xfeff, ...Array.from(text, (c) => c.charCodeAt(0))]).buffer);
    const recording = await ready(named("x.xml", wide));
    expect(recording.info.channels[0]!.runs[0]!.count).toBe(200000);
    expect(await samples(recording, "II", 131000, 3)).toEqual([10, 15, 20]);
  });

  it("gives what is left of a cut-off file", async () => {
    const text = new TextDecoder().decode(bytesOf("hl7.xml"));
    const recording = await ready(named("x.xml", text.slice(0, text.indexOf("<digits>") + 5000)));
    expect(codes(recording)).toContain("cut-off");
  });

  it("does not follow what a document points to", async () => {
    const text = `<!DOCTYPE AnnotatedECG [<!ENTITY a SYSTEM "file:///etc/passwd"><!ENTITY b "&a;&a;">]><AnnotatedECG><name>&b;</name></AnnotatedECG>`;
    expect((await refused(named("x.xml", text))).code).toBe("no-ecg");
  });

  it("never lets damage in packed samples pass unnoticed", async () => {
    for (const name of ["muse.xml", "philips.xml"]) {
      const text = new TextDecoder().decode(bytesOf(name));
      const at = name === "muse.xml" ? text.lastIndexOf("<WaveFormData>") + 5000 : text.indexOf("</parsedwaveforms>") - 9000;
      const odd = `${text.slice(0, at)}?${text.slice(at + 1)}`;
      expect((await refused(named(name, odd))).code).toBe("damaged");
    }
    const text = new TextDecoder().decode(bytesOf("muse.xml"));
    const at = text.lastIndexOf("<WaveFormData>") + 5000;
    const changed = `${text.slice(0, at)}${text[at] === "A" ? "B" : "A"}${text.slice(at + 1)}`;
    expect(codes(await ready(named("muse.xml", changed)))).toContain("checksum");
  });

  it("says so when a kind of XML was never tested", async () => {
    expect(await refused(named("x.xml", "<?xml version='1.0'?><CardiologyXML><a/></CardiologyXML>"))).toMatchObject({ code: "untested", text: expect.stringContaining("CardioSoft") as string });
  });
});

describe("DICOM", () => {
  const TWELVE = "1.2.840.10008.5.1.4.1.1.9.1.1";
  const channel = (name: string, more: Dcm[] = []): Dcm[] => [
    [0x003a0208, "SQ", [[[0x00080104, "LO", name]]]], [0x003a0210, "DS", "0.005"], [0x003a0211, "SQ", [[[0x00080100, "SH", "mV"]]]], [0x003a0212, "DS", "1"], ...more,
  ];
  const group = (offsetMs: number | null, channels: Dcm[][], values: number[], more: Dcm[] = []): Dcm[] => [
    ...(offsetMs === null ? [] : [[0x00181068, "DS", offsetMs] as Dcm]), [0x003a0004, "CS", "ORIGINAL"], [0x003a0005, "US", channels.length], [0x003a0010, "UL", values.length / channels.length], [0x003a001a, "DS", "500"],
    [0x003a0200, "SQ", channels], [0x54001004, "US", 16], [0x54001006, "CS", "SS"], ...more, [0x54001010, "OW", new Uint8Array(new Int16Array(values).buffer)],
  ];
  const when: Dcm[] = [[0x0008002a, "DT", "20260302221500.250"], [0x00080060, "CS", "ECG"], [0x00080201, "SH", "+0100"]];

  it("uses group times, delays, baselines and padding", async () => {
    const file = dicomFile(TWELVE, [...when, [0x54000100, "SQ", [
      group(1000, [channel("Lead I", [[0x003a0213, "DS", "0.1"]]), channel("Lead V1", [[0x003a0214, "DS", "0.0005"]])], [100, 1, -32768, 2, 102, 3], [[0x5400100a, "OW", new Uint8Array(new Int16Array([-32768]).buffer)]]),
      group(3500, [channel("Lead II")], [7, 8]),
    ]]]);
    const recording = await ready(named("x.dcm", file));
    const { info } = recording;
    expect(wall(info.start)).toBe("2026-03-02T22:15:01.250");
    expect(info.start.offsetMin).toBe(60);
    expect(info.channels.map((c) => [c.id, Math.round(c.runs[0]!.startSec * 1e6) / 1e6])).toEqual([["I", 0], ["V1", 0.0005], ["II", 2.5]]);
    expect(await samples(recording, "I", 0, 3)).toEqual([600, NaN, 610]); // the baseline is in millivolts, like the values
    expect(info.warnings).toEqual([]);
  });

  it("warns when groups do not say how they lie in time", async () => {
    const file = dicomFile(TWELVE, [...when, [0x54000100, "SQ", [group(null, [channel("Lead I")], [1, 2]), group(null, [channel("Lead V1")], [1, 2])]]]);
    expect(codes(await ready(named("x.dcm", file)))).toEqual(["group-times"]);
  });

  it("reads marks as moments, stretches, seconds and clock times", async () => {
    const mark = (text: string, type: string, more: Dcm): Dcm[] => [[0x0040a0b0, "US", [1, 0]], [0x0040a130, "CS", type], more, [0x00700006, "ST", text]];
    const marks: Dcm = [0x0040b020, "SQ", [
      mark("Fiducial Point", "POINT", [0x0040a132, "UL", [1]]), mark("noise", "SEGMENT", [0x0040a132, "UL", [101, 201]]),
      mark("Event marker", "POINT", [0x0040a138, "DS", "0.5"]), mark("by clock", "POINT", [0x0040a13a, "DT", "20260302221500.950"]), mark("lost", "POINT", [0x0040a132, "UL", [99999]]),
    ]];
    const recording = await ready(named("x.dcm", dicomFile(TWELVE, [...when, marks, [0x54000100, "SQ", [group(0, [channel("Lead II")], Array<number>(500).fill(0))]]])));
    const { markers } = await recording.marks();
    expect(markers.map((m) => [m.kind, Math.round(m.atSec * 1000), m.untilSec, m.text])).toEqual([["wave", 0, null, "Fiducial Point"], ["comment", 200, 0.4, "noise"], ["button", 500, null, "Event marker"], ["comment", 700, null, "by clock"]]);
    expect(codes(recording)).toEqual(["marks-outside"]);
  });

  it("turns scans and reports away, and says what they are", async () => {
    // The pixels are not read: this file claims four gigabytes and has none.
    const pixels = joined(dcm([[0x00080060, "CS", "MR"]]), Uint8Array.of(0xe0, 0x7f, 0x10, 0, 0x4f, 0x57, 0, 0, 0xfe, 0xff, 0xff, 0xff));
    const scan = joined(dicomFile("1.2.840.10008.5.1.4.1.1.4", []), pixels);
    expect(await refused(named("scan.dcm", scan))).toEqual(expect.objectContaining({ code: "picture", text: "This is an MRI scan, not an EKG." }));
    expect(await refused(named("a.dcm", dicomFile("1.2.840.10008.5.1.4.1.1.104.1", [])))).toMatchObject({ code: "report" });
    expect(await refused(named("a.dcm", dicomFile("1.2.840.10008.5.1.4.1.1.9.7.4", [])))).toMatchObject({ code: "other-signal" });
  });
});
