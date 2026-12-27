"""Actualizarea zilnică. Rulează noaptea, din GitHub Actions, cron sau Task Scheduler.

    python scripts/actualizeaza.py

Descarcă doar zilele noi. Zilele foarte recente vin dintr-un model rapid (provizorii) și
sunt înlocuite automat cu datele finale ERA5, care apar după circa 6 zile.
Fișierele sunt scrise numai dacă toate datele au fost citite cu succes.
"""
import datetime as dt
import json
import pathlib

import numpy as np

import sursa

RAD = pathlib.Path(__file__).resolve().parent.parent
DATE = RAD / "site/data"
MASURI = ("max", "min", "med", "ploaie", "ninsoare")
ANI_IN_URMA = 3


def zile_in_an(an):
    return (dt.date(an + 1, 1, 1) - dt.date(an, 1, 1)).days


def main():
    loc = json.loads((RAD / "scripts/locatii.json").read_text("utf-8"))
    acum = dt.datetime.now(dt.timezone.utc)
    ieri = (acum + dt.timedelta(hours=2)).date() - dt.timedelta(1)
    ani = range(ieri.year - ANI_IN_URMA, ieri.year + 1)
    inceput = dt.date(ani[0], 1, 1)
    total = (ieri - inceput).days + 1

    # ce avem deja
    tot = {m: np.full((len(loc), total), np.nan) for m in MASURI}
    complet = True
    for an in ani:
        cale = DATE / f"zile-{an}.json"
        vechi = json.loads(cale.read_text("utf-8")) if cale.exists() else {}
        d0 = (dt.date(an, 1, 1) - inceput).days
        for k, l in enumerate(loc):
            if l["id"] not in vechi:
                complet = complet and an == ieri.year and ieri.timetuple().tm_yday < 15
                continue
            for m in MASURI:
                v = np.array(vechi[l["id"]][m], dtype=float)[: total - d0]
                tot[m][k, d0:d0 + len(v)] = v
    stare_f = DATE / "stare.json"
    stare = json.loads(stare_f.read_text("utf-8")) if stare_f.exists() else None

    # datele finale: de la ultima zi finală cunoscută, cu 10 zile suprapunere
    de_la = inceput
    if complet and stare:
        de_la = max(inceput, dt.date.fromisoformat(stare["final_pana_la"]) - dt.timedelta(10))
    finale = sursa.zile("copernicus_era5", loc, de_la, ieri)
    ok = ~np.isnan(np.stack([finale[m] for m in MASURI])).any(axis=(0, 1))
    if not ok.any():
        raise SystemExit("Sursa nu a returnat nicio zi finală; păstrez datele existente.")
    ultima_finala = de_la + dt.timedelta(int(np.flatnonzero(ok)[-1]))
    s = (de_la - inceput).days
    for m in MASURI:
        np.copyto(tot[m][:, s:], finale[m], where=~np.isnan(finale[m]))

    # datele provizorii pentru zilele rămase
    if ultima_finala < ieri:
        p0 = ultima_finala + dt.timedelta(1)
        prov = sursa.zile("ecmwf_ifs", loc, p0, ieri)
        s = (p0 - inceput).days
        for m in MASURI:
            np.copyto(tot[m][:, s:], prov[m], where=~np.isnan(prov[m]))

    pline = ~np.isnan(np.stack([tot[m] for m in MASURI])).any(axis=(0, 1))
    goluri = int((~pline[: int(np.flatnonzero(pline)[-1]) + 1]).sum())
    if goluri:
        raise SystemExit(f"{goluri} zile lipsesc din mijlocul seriei; păstrez datele existente.")
    sfarsit = inceput + dt.timedelta(int(np.flatnonzero(pline)[-1]))

    for an in ani:
        d0 = (dt.date(an, 1, 1) - inceput).days
        d1 = min(d0 + zile_in_an(an), (sfarsit - inceput).days + 1)
        if d1 <= d0:
            continue
        linii = []
        for k, l in enumerate(loc):
            val = {m: [round(float(x), 1) + 0.0 for x in tot[m][k, d0:d1]] for m in MASURI}
            linii.append(json.dumps(l["id"]) + ":" + json.dumps(val, separators=(",", ":")))
        (DATE / f"zile-{an}.json").write_text("{\n" + ",\n".join(linii) + "\n}\n", "utf-8")
    for f in DATE.glob("zile-*.json"):
        if int(f.stem[5:]) < ani[0]:
            f.unlink()

    public = [{c: l[c] for c in ("id", "nume", "judet")} for l in loc]
    (DATE / "locatii.json").write_text(json.dumps(public, ensure_ascii=False, indent=0) + "\n", "utf-8")
    stare_f.write_text(json.dumps({
        "prima_zi": inceput.isoformat(),
        "ultima_zi": sfarsit.isoformat(),
        "final_pana_la": min(ultima_finala, sfarsit).isoformat(),
        "actualizat": acum.isoformat(timespec="minutes"),
    }, indent=1) + "\n", "utf-8")
    print(f"Date {inceput} – {sfarsit}, finale până la {ultima_finala}.")


if __name__ == "__main__":
    main()
