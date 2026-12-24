# Sample recordings for the tests

Short pieces of published recordings. `make.py` cuts them out of the originals and writes `expected.json` with the values
other, established readers give for them. Names, numbers and places that could point to a person were taken out, also
where the publisher had left them in. Do not add a recording of someone we know, and do not add a file without a licence
that allows it here.

| File | What it is | From | Licence | Changed |
|---|---|---|---|---|
| `faros180.edf` | Bittium Faros 180, on a pig, button pressed 7 times | Zenodo [10.5281/zenodo.25494087](https://doi.org/10.5281/zenodo.25494087) | CC BY 4.0 | first 2 minutes of a day |
| `besa-edfplus.edf` | BESA export, EDF+ with marks | Zenodo [10.5281/zenodo.4688758](https://doi.org/10.5281/zenodo.4688758) | CC0 | birth date taken out |
| `100.*` | MIT-BIH Arrhythmia Database, record 100 | [PhysioNet](https://physionet.org/content/mitdb/1.0.0/) | ODC-By 1.0 | first minute |
| `041s*`, `formats/*` | samples of wfdb-python (MIMIC excerpt in two parts, one signal per storage format) | [wfdb-python](https://github.com/MIT-LCP/wfdb-python) | MIT | no |
| `example.scp`, `hl7.xml` | examples of ECGToolkit, made-up patient | [ecgtoolkit-cs](https://sourceforge.net/projects/ecgtoolkit-cs/) | Apache-2.0 | XML: leads I and II only |
| `muse.xml` | GE MUSE, teaching example of the First Affiliated Hospital of Guangxi Medical University | [ECG-Master-Studio](https://github.com/HexBladeNB/ECG-Master-Studio) | MIT, (c) 2025 六脉神剑真厉害 | no |
| `philips.xml` | Philips HeartStart MRx | [sierraecg](https://pypi.org/project/sierraecg/) | MIT | place and incident number taken out |
| `mortara.dcm` | Mortara ELI 250 | [dicom-ecg-plot](https://github.com/marcodebe/dicom-ecg-plot) | MIT | all details about person and place taken out |
| `apple-watch.csv` | Apple Watch, decimal comma | [apple-ecg-examples](https://huggingface.co/datasets/fabriciojm/apple-ecg-examples) | MIT | no |
| `bitalino.txt` | BITalino, OpenSignals | [opensignalsreader](https://pypi.org/project/opensignalsreader/) | MIT | first 3 s |
| `shimmer.csv` | Shimmer and a watch, two sessions | Zenodo [10.5281/zenodo.10717903](https://doi.org/10.5281/zenodo.10717903) | CC BY 4.0 | 3 s around the break |

No free sample was found for ISHNE, for EDF+ with real gaps, or for marks spread over a BDF file. The tests make those
themselves (`test/make.ts`), so they show that the reader follows the written format, not that it copes with every
recorder. ISHNE was also checked by hand against a real file that may not be published.
