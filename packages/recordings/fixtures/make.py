"""Makes the files in this folder from the published originals, and expected.json from established readers.

    python make.py <folder with the originals>

The expected values come from pyEDFlib, wfdb-python, pydicom and pandas, never from this package. Values of the SCP and
XML files come from ECGDataKit, which was run on the originals; those files are only shortened or cleared of names here.
Needs: pyedflib, wfdb, pydicom, pandas.
"""
import json, os, re, shutil, sys

import pandas as pd
import pydicom, pyedflib, wfdb

SRC = os.path.abspath(sys.argv[1])
OUT = os.path.dirname(os.path.abspath(__file__))
src = lambda *p: os.path.join(SRC, *p)
out = lambda *p: os.path.join(OUT, *p)
expected = {}


def lead(values, rate, scale=1.0, start=0.0):
    values = [None if v != v else round(float(v) * scale, 4) for v in values]
    mid = len(values) // 2
    return {"rate": rate, "count": len(values), "first": values[:20], "mid": [mid, values[mid : mid + 20]], "startSec": start}


def edf(name, start, marks, picks):
    with pyedflib.EdfReader(out(name)) as f:
        labels = f.getSignalLabels()
        expected[name] = {
            "start": start,
            "leads": {p: lead(f.readSignal(labels.index(p)), f.getSampleFrequency(labels.index(p))) for p in picks},
            "marks": marks,
        }


# Bittium Faros 180, the first two minutes of a day: 1 s records, 5 signals.
RECORDS = 120
with open(src("edf-bdf/samples/faros-zenodo-811/2026-04-27_811-1st_Faros180.edf"), "rb") as f:
    head = f.read(1536)
    size = 2 * sum(int(head[256 + 5 * 216 + 8 * i :][:8]) for i in range(5))
    body = f.read(size * RECORDS)
with open(out("faros180.edf"), "wb") as f:
    f.write(head[:236] + str(RECORDS).ljust(8).encode() + head[244:] + body)
edf("faros180.edf", "2026-04-27T10:53:06", [16, 36, 48, 54, 64, 76, 78], ["ECG"])

# The birth date is taken out of the header.
with open(src("edf-bdf/samples/besa-cc0/S65.edf"), "rb") as f:
    data = f.read()
open(out("besa-edfplus.edf"), "wb").write(data[:8] + b"0 X X X".ljust(80) + data[88:])
x = json.load(open(src("edf-bdf/samples/besa-cc0/S65.edf.expected.json")))  # pyEDFlib refuses EDF+D; these are MNE's
expected["besa-edfplus.edf"] = {
    "start": "2015-09-29T07:00:10",
    "leads": {l["label"]: {"rate": l["rate"], "count": l["samples"], "first": l["first20"], "mid": [l["midStart"], l["mid20"]], "startSec": 0} for l in x["leads"]},
    "marks": [round(m["seconds"] - x["firstRecordOnset"], 6) for m in x["markers"]],
}

# MIT-BIH record 100, the first minute.
fs, minute = 360, 60 * 360
with open(src("ishne-wfdb/samples/mitdb-100/100.dat"), "rb") as f:
    open(out("100.dat"), "wb").write(f.read(minute * 3))
text = open(src("ishne-wfdb/samples/mitdb-100/100.hea")).read()
text = text.replace("650000", str(minute)).replace(" 995 -22131 0 MLII", " 995 0 0 MLII").replace(" 1011 20052 0 V5", " 1011 0 0 V5")
open(out("100.hea"), "w").write(re.sub(r"(11 1024 \d+) 0 0 ", r"\1 0 0 ", text))
marks = wfdb.rdann(src("ishne-wfdb/samples/mitdb-100/100"), "atr", sampto=minute)
wfdb.wrann("100", "atr", marks.sample, symbol=marks.symbol, aux_note=marks.aux_note, fs=fs, write_dir=OUT)
for name in ["041s.hea", "041s01.hea", "041s01.dat", "041s02.hea", "041s02.dat"]:
    shutil.copy(src("ishne-wfdb/samples/multi-fixed", name), out(name))
os.makedirs(out("formats"), exist_ok=True)
for name in ["binformats.hea"] + [f"binformats.d{i}" for i in range(10)]:
    shutil.copy(src("ishne-wfdb/samples/wfdbpy-binformats", name), out("formats", name))


def mit(name, file, start, marks=None):
    r = wfdb.rdrecord(out(file), smooth_frames=False)
    leads = {}
    for i, sig in enumerate(r.sig_name):
        if r.units[i] == "mV":
            leads[sig] = lead(r.e_p_signal[i], r.fs * r.samps_per_frame[i], 1000)
    expected[name] = {"start": start, "leads": leads, "marks": marks}


mit("100.hea", "100", None)
expected["100.hea"]["beats"] = [round(s / fs, 6) for s, c in zip(marks.sample, marks.symbol) if c != "+"]
expected["100.hea"]["codes"] = [c for c in marks.symbol if c != "+"]
mit("041s.hea", "041s", "1994-10-26T08:26:04")
mit("formats/binformats.hea", "formats/binformats", None)


def checked(name, path, keep=None):
    x = json.load(open(src("scp-aecg/samples", path + ".expected.json")))
    leads = {
        n: {"rate": x["format_rate_hz"], "count": x["samples_per_lead"][n], "first": v, "mid": [x["mid"]["start_index_0based"], x["mid"]["values"][n]], "startSec": 0}
        for n, v in x["first_20"].items() if not keep or n in keep
    }
    expected[name] = {"start": x["start_wall_clock"], "leads": leads, "marks": None}


shutil.copy(src("scp-aecg/samples/ecgtoolkit/Example.scp"), out("example.scp"))
checked("example.scp", "ecgtoolkit/Example.scp")

# Only leads I and II, on the strip and in the averaged beat: 90 instead of 511 KB.
text = open(src("scp-aecg/samples/ecgtoolkit/Example.xml"), encoding="utf8").read()
part = re.compile(r'<component>\s*<sequence>\s*<code code="MDC_ECG_LEAD_(\w+)".*?</sequence>\s*</component>\s*', re.S)
text = part.sub(lambda m: m[0] if m[1] in ("I", "II") else "", text)
open(out("hl7.xml"), "w", encoding="utf8").write(text)
checked("hl7.xml", "ecgtoolkit/Example.xml", ["I", "II"])
shutil.copy(src("scp-aecg/samples/guangxi-muse/guangxi_teaching_sinus_rhythm.xml"), out("muse.xml"))
checked("muse.xml", "guangxi-muse/guangxi_teaching_sinus_rhythm.xml")

# The hospital, the machine and the incident number are taken out.
text = open(src("scp-aecg/samples/philips-spxml/129DYPRG.XML"), encoding="utf8").read()
for tag in ["patientid", "institutionname", "institutionlocationid", "departmentid", "documentname"]:
    text = re.sub(rf"<{tag}>[^<]*</{tag}>", f"<{tag}></{tag}>", text)
text = re.sub(r"<userdefines>.*?</userdefines>", "", text, flags=re.S)
assert "1112010721168" not in text and "GE EMS" not in text
open(out("philips.xml"), "w", encoding="utf8").write(text)
checked("philips.xml", "philips-spxml/129DYPRG.XML")

# Mortara ELI 250. Everything that could point to a person or a place is taken out.
d = pydicom.dcmread(src("dicom-csv/samples/dicom-ecg-plot/anonymous_ecg.dcm"))
for tag in list(d.keys()):
    if tag.group in (0x0010, 0x0020, 0x0032, 0x0038, 0x0040) and tag not in (0x0040B020,) and d[tag].VR not in ("SQ", "US", "UI"):
        d[tag].value = None if d[tag].VR in ("DS", "IS") else ""
    elif d[tag].keyword in ("InstitutionName", "InstitutionAddress", "StationName", "InstitutionalDepartmentName", "OperatorsName", "AccessionNumber",
                            "ReferringPhysicianName", "PhysiciansOfRecord", "NameOfPhysiciansReadingStudy", "DeviceSerialNumber", "StudyDescription"):
        d[tag].value = ""
d.remove_private_tags()
for i, tag in enumerate(("SOPInstanceUID", "StudyInstanceUID", "SeriesInstanceUID")):
    setattr(d, tag, f"2.25.{i + 1}")
d.file_meta.MediaStorageSOPInstanceUID = d.SOPInstanceUID
d.save_as(out("mortara.dcm"))
d = pydicom.dcmread(out("mortara.dcm"))
g = d.WaveformSequence[0]
names = [re.sub(r"^Lead | \(.*", "", c.ChannelSourceSequence[0].CodeMeaning).replace("aVR", "aVR") for c in g.ChannelDefinitionSequence]
table = d.waveform_array(0)
points = [a for a in d.WaveformAnnotationSequence if a.get("ReferencedSamplePositions") and a.ReferencedWaveformChannels[0] == 1]
expected["mortara.dcm"] = {
    "start": "2013-01-25T10:59:19",
    "leads": {n: lead(table[:, i], float(g.SamplingFrequency)) for i, n in enumerate(names)},
    "marks": sorted((p - 1) / float(g.SamplingFrequency) for a in points for p in ([a.ReferencedSamplePositions] if isinstance(a.ReferencedSamplePositions, int) else a.ReferencedSamplePositions)),
}

shutil.copy(src("dicom-csv/samples/hf-apple2/ecg_2025-01-15.csv"), out("apple-watch.csv"))
v = pd.read_csv(out("apple-watch.csv"), skiprows=12, header=None, sep=";", decimal=",")[0]
expected["apple-watch.csv"] = {"start": "2025-01-15T00:05:27", "leads": {"I": lead(v, 512)}, "marks": []}

lines = open(src("dicom-csv/samples/opensignalsreader/opensignalsreader/files/SampleECG.txt")).read().split("\n")
open(out("bitalino.txt"), "w").write("\n".join(lines[:3003]) + "\n")
v = pd.read_csv(out("bitalino.txt"), sep="\t", comment="#", header=None)[5]
expected["bitalino.txt"] = {"start": "2016-06-11T07:03:47.29", "leads": {"ECG": lead(v, 1000)}, "marks": []}

# Two sessions with a break of 38 s and some lost blocks: the end of one and the beginning of the other.
rows = open(src("dicom-csv/samples/z10717903/Subj_10.csv"), newline="").read().split("\r\n")
open(out("shimmer.csv"), "w", newline="").write("\r\n".join([rows[0]] + rows[39138 - 1499 : 39138 + 1501]) + "\r\n")
# The columns have different lengths, so some lines have no EKG.
t = pd.read_csv(out("shimmer.csv")).dropna(subset=["ECG_SHIMMER_TIMESTAMP"]).reset_index(drop=True)
ms = t.ECG_SHIMMER_TIMESTAMP
expected["shimmer.csv"] = {
    "start": str(pd.to_datetime(ms[0], unit="ms")).replace(" ", "T"),
    "leads": {"ECG_SHIMMER_DATA": lead(t.ECG_SHIMMER_DATA, None, 1000)},
    "marks": [0.0, float(ms[t.CONDITION.ne("Rest").idxmax()] - ms[0]) / 1000],
    "seconds": float(ms.iloc[-1] - ms[0]) / 1000,
}

with open(out("expected.json"), "w") as f:
    json.dump(expected, f, separators=(",", ":"))
