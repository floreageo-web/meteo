"""Citirea datelor meteo din arhiva publică Open-Meteo (AWS Open Data, licență CC BY 4.0).

Nu folosește API-ul Open-Meteo și nu are nevoie de cont sau cheie. Se citesc prin HTTPS
doar bucățile de fișier necesare fiecărei locații.

Dacă vreodată se schimbă furnizorul, este de înlocuit doar acest fișier: restul
proiectului folosește numai funcția `zile()`.
"""
import datetime as dt
import http.client
import json
import ssl
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from omfiles import OmFileReader

GAZDA = "openmeteo.s3.amazonaws.com"
ORE_PE_BUCATA = 504          # un fișier chunk_N.om acoperă 21 de zile
PRIMUL_AN_BUCATI = 2022      # până în 2021 datele sunt în fișiere anuale
DECALAJ_ORE = 2              # ziua se calculează la ora României de iarnă (UTC+2), tot anul
VARIABILE = ("temperature_2m", "precipitation", "snowfall_water_equivalent")
EPOCA = dt.date(1970, 1, 1)
FIRE = 32


class Lipsa(Exception):
    """Fișierul nu există în arhivă."""


class _Fisiere:
    """Acces la fișiere prin HTTPS, cu reîncercări și cu o mică memorie de blocuri."""

    BLOC = 1 << 16

    def __init__(self):
        self._local = threading.local()
        self._tls = ssl.create_default_context()

    def _cere(self, metoda, cale, antete=None):
        eroare = None
        for incercare in range(6):
            try:
                con = getattr(self._local, "con", None)
                if con is None:
                    con = http.client.HTTPSConnection(GAZDA, timeout=40, context=self._tls)
                    self._local.con = con
                con.request(metoda, "/data/" + cale, headers=antete or {})
                r = con.getresponse()
                corp = r.read()
                if r.status in (403, 404):
                    raise Lipsa(cale)
                if r.status in (200, 206):
                    return r, corp
                eroare = RuntimeError(f"HTTP {r.status} pentru {cale}")
            except (OSError, http.client.HTTPException) as e:
                eroare = e
            self._local.con = None
            time.sleep(min(2 ** incercare * 0.5, 10))
        raise RuntimeError(f"Nu pot citi {cale}: {eroare}")

    def json(self, cale):
        return json.loads(self._cere("GET", cale)[1])

    def deschide(self, cale):
        return OmFileReader.from_fsspec(_Unul(self), cale)


class _Unul:
    """Interfața minimă cerută de omfiles: size() și cat_file()."""

    def __init__(self, fisiere):
        self.f = fisiere
        self.marime = None
        self.blocuri = {}

    def size(self, path):
        if self.marime is None:
            self.marime = int(self.f._cere("HEAD", path)[0].getheader("Content-Length"))
        return self.marime

    def cat_file(self, path, start=None, end=None, **_):
        B = self.f.BLOC
        start, end = start or 0, min(end or self.size(path), self.size(path))
        bucati = []
        for b in range(start // B, (end - 1) // B + 1):
            if b not in self.blocuri:
                ultim = min((b + 1) * B, self.marime) - 1
                self.blocuri[b] = self.f._cere("GET", path, {"Range": f"bytes={b * B}-{ultim}"})[1]
            bucati.append(self.blocuri[b])
        tot = b"".join(bucati)
        baza = start // B * B
        return tot[start - baza:end - baza]


FISIERE = _Fisiere()


def _ora(zi):
    return (zi - EPOCA).days * 24


def _celule_era5(locatii):
    rel = FISIERE.deschide("copernicus_era5/static/HSURF.om")
    out = []
    for l in locatii:
        y, x = round((l["celula"][0] + 90) * 4), round((l["celula"][1] + 180) * 4)
        out.append((y, x, float(np.asarray(rel[y, x]).squeeze())))
    return out


def _celule_ifs(locatii):
    rel = FISIERE.deschide("ecmwf_ifs/static/HSURF.om")
    out = []
    for l in locatii:
        x = l["punct_ifs"]     # punct de uscat din grila ECMWF O1280, circa 9 km
        out.append((0, x, float(np.asarray(rel[0, x]).squeeze())))
    return out


def _citeste(model, variabila, fisier, celule):
    unice = sorted({(y, x) for y, x, _ in celule})
    try:
        r = FISIERE.deschide(f"{model}/{variabila}/{fisier}.om")
    except Lipsa:
        return None
    valori = {c: np.asarray(r[c[0], c[1], :], dtype=np.float64).ravel() for c in unice}
    return np.stack([valori[(y, x)] for y, x, _ in celule])


def zile(model, locatii, prima, ultima, progres=None):
    """Valori zilnice pentru fiecare locație, de la `prima` la `ultima` (inclusiv).

    model: "copernicus_era5" (date finale) sau "ecmwf_ifs" (date provizorii).
    Întoarce dict cu matrice [locație, zi]: max, min, med (°C), ploaie (mm), ninsoare (cm).
    Zilele fără toate cele 24 de ore sunt NaN.
    """
    celule = _celule_era5(locatii) if model == "copernicus_era5" else _celule_ifs(locatii)
    h0 = _ora(prima) - DECALAJ_ORE
    n = ((ultima - prima).days + 1) * 24
    ore = {v: np.full((len(locatii), n), np.nan) for v in VARIABILE}

    fisiere = []   # (nume, prima oră)
    start_bucati = h0
    if model == "copernicus_era5" and prima.year < PRIMUL_AN_BUCATI:
        for an in range(max(prima.year - 1, 1940), min(ultima.year, PRIMUL_AN_BUCATI - 1) + 1):
            fisiere.append((f"year_{an}", _ora(dt.date(an, 1, 1))))
        start_bucati = _ora(dt.date(PRIMUL_AN_BUCATI, 1, 1))
    for c in range(start_bucati // ORE_PE_BUCATA, (h0 + n - 1) // ORE_PE_BUCATA + 1):
        fisiere.append((f"chunk_{c}", c * ORE_PE_BUCATA))

    sarcini = [(v, nume, t) for v in VARIABILE for nume, t in fisiere]

    def lucreaza(s):
        return s, _citeste(model, s[0], s[1], celule)

    with ThreadPoolExecutor(FIRE) as ex:
        for i, ((v, nume, t), a) in enumerate(ex.map(lucreaza, sarcini), 1):
            if progres and i % 25 == 0:
                progres(i, len(sarcini))
            if a is None:
                continue
            d = max(t, h0)
            s = min(t + a.shape[1], h0 + n)
            if s > d:
                bloc = a[:, d - t:s - t]
                tinta = ore[v][:, d - h0:s - h0]
                np.copyto(tinta, bloc, where=~np.isnan(bloc))

    T, P, S = (ore[v].reshape(len(locatii), -1, 24) for v in VARIABILE)
    # corecție de altitudine: 0,65 °C la 100 m între celula modelului și oraș
    dz = np.array([c[2] - l["altitudine"] for c, l in zip(celule, locatii)])
    T = T + (dz * 0.0065)[:, None, None]
    # unde celula e cu peste 100 m mai sus decât orașul, ninsoarea la peste 0 °C devine ploaie
    S = np.where((dz > 100)[:, None, None] & (T >= 0), 0.0, S)
    return {
        "max": T.max(2),
        "min": T.min(2),
        "med": T.mean(2),
        "ploaie": np.maximum(P - S, 0).sum(2),
        "ninsoare": S.sum(2) * 0.7,   # 1 mm apă ≈ 0,7 cm zăpadă proaspătă
    }
