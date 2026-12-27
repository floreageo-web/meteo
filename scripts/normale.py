"""Calculează mediile multianuale pentru fiecare zi din calendar. Se rulează o singură dată.

    python scripts/normale.py [ultimul_an]

Rezultat: site/data/normale.json, cu două perioade de referință: din 1940 și 1991-2020.
De rulat din nou doar dacă se adaugă un oraș sau se dorește includerea unui an nou.
"""
import datetime as dt
import json
import pathlib
import sys

import numpy as np

import sursa

RAD = pathlib.Path(__file__).resolve().parent.parent
MASURI = ("max", "min", "med", "ploaie", "ninsoare")
# mm, cm: aceleași praguri ca în site/app.js. 2 mm, nu 1 mm, pentru că modelul împrăștie
# ploaia pe o celulă de 25 km și dă prea multe zile cu ploaie foarte slabă.
# La ninsoare, 0,1 cm: contează orice zi în care a nins, chiar dacă zăpada se topește.
PRAG_PLOAIE, PRAG_NINSOARE = 2.0, 0.1


def main():
    ultim = int(sys.argv[1]) if len(sys.argv) > 1 else dt.date.today().year - 1
    loc = json.loads((RAD / "scripts/locatii.json").read_text("utf-8"))
    prima = dt.date(1940, 1, 1)
    d = sursa.zile("copernicus_era5", loc, prima, dt.date(ultim, 12, 31),
                   lambda i, n: print(f"{i}/{n} fișiere", flush=True))
    d["zile_ploaie"] = np.where(np.isnan(d["ploaie"]), np.nan, d["ploaie"] >= PRAG_PLOAIE)
    d["zile_ninsoare"] = np.where(np.isnan(d["ninsoare"]), np.nan, 
                                   np.round(d["ninsoare"], 1) >= PRAG_NINSOARE)   # rotunjit ca în zile-*.json
    if len(sys.argv) > 2:                # opțional: păstrează seria brută pentru verificări
        np.savez_compressed(sys.argv[2], **d)

    date = [prima + dt.timedelta(i) for i in range(d["max"].shape[1])]
    # poziția în calendarul de 366 de zile (29 februarie = 59)
    poz = np.array([(dt.date(2000, x.month, x.day) - dt.date(2000, 1, 1)).days for x in date])
    ani = np.array([x.year for x in date])
    lipsa = int(np.isnan(d["max"]).sum())
    print("zile-oraș fără date:", lipsa, "din", d["max"].size)

    ref = {}
    for cheie, a, b in (("lung", 1940, ultim), ("norma", 1991, 2020)):
        masca = (ani >= a) & (ani <= b)
        orase = {}
        for k, l in enumerate(loc):
            orase[l["id"]] = {
                m: [round(float(np.nanmean(v[k, masca & (poz == p)])), 3) for p in range(366)]
                for m, v in d.items()
            }
        ref[cheie] = {"din": a, "pana": b, "orase": orase}
    (RAD / "site/data/normale.json").write_text(json.dumps(ref, separators=(",", ":")), "utf-8")
    print("scris site/data/normale.json")


if __name__ == "__main__":
    main()
