# Meteo: ghid de instalare și predare

Meteo compară vremea din două perioade, în 39 de orașe din România, și arată alături media multianuală (1940–2025 sau 1991–2020).

Este un site static: fără bază de date, fără conturi și fără chei. Un script Python adaugă în fiecare noapte zilele noi.

| Unde | Ce conține |
|---|---|
| `site/` | tot ce se publică: pagina, fonturile și datele |
| `site/data/` | datele zilnice și mediile multianuale, generate de scripturi |
| `scripts/actualizeaza.py` | actualizarea de noapte |
| `scripts/normale.py` | mediile multianuale; a fost rulat deja |
| `scripts/sursa.py` | citirea din arhiva meteo |
| `scripts/locatii.json` | lista orașelor |
| `.github/workflows/actualizare.yml` | automatizarea GitHub |

## Varianta 1: GitHub

### Prima publicare
1. Creează un repository numit `meteo`. Pe planul gratuit trebuie să fie public ca să funcționeze GitHub Pages.
2. Din **Settings → Pages → Source** alege **GitHub Actions**.
3. Încarcă proiectul pe ramura `main`. Site-ul apare la `https://CONT.github.io/meteo/`.
4. Din **Actions → Actualizare și publicare → Run workflow** pornește o actualizare de probă.

### Transferul către alt cont
1. **Settings → General → Danger Zone → Transfer ownership**, apoi numele noului cont. Pentru o organizație ai nevoie de dreptul de a crea repository-uri în ea; altfel, transferă unei persoane din organizație.
2. Noul proprietar verifică în **Settings → Pages** că sursa este **GitHub Actions**, iar în **Actions** că automatizarea este pornită.
3. Noul proprietar schimbă ora din linia `cron` a fișierului `actualizare.yml` și salvează. Astfel programarea nu mai depinde de contul vechi.
4. Rulează o dată automatizarea cu **Run workflow** și comunică noul link.

GitHub poate opri programarea la repository-urile publice fără activitate timp de 60 de zile. Salvarea zilnică a datelor contează ca activitate. Dacă se oprește totuși, se repornește din **Actions**.

## Varianta 2: serverul propriu

Cerințe: orice server web (IIS, Apache, Nginx), Python 3.10 sau mai nou și acces HTTPS la `openmeteo.s3.amazonaws.com`.

1. Copiază proiectul pe server, de exemplu în `C:\meteo` sau `/opt/meteo`.
2. Configurează serverul web să publice **doar folderul `site`**. În IIS, verifică să existe tipul MIME `application/json` pentru `.json` și `font/woff2` pentru `.woff2`.
3. Instalează biblioteca necesară: `pip install -r requirements.txt`
4. Rulează o dată: `python scripts/actualizeaza.py`
5. Programează aceeași comandă în fiecare noapte, după ora 05:00.

Linux, cu cron:

```
23 5 * * * cd /opt/meteo && python3 scripts/actualizeaza.py >> /var/log/meteo.log 2>&1
```

Windows, cu Task Scheduler: programul este `python`, argumentul `scripts\actualizeaza.py`, iar „Start in” este `C:\meteo`.

Accesul doar pentru angajați se stabilește din serverul web sau din rețea. Site-ul nu are autentificare proprie.

## Cum verifici că funcționează

- În antetul site-ului apare **ultima zi cu date**, în mod normal ieri. După 3 zile fără actualizare apare un avertisment.
- Dacă descărcarea eșuează, scriptul se oprește cu eroare și păstrează datele vechi. A doua noapte recuperează singur zilele lipsă.

## Despre date

- **Sursa:** reanaliza ERA5 (Copernicus / ECMWF), citită din arhiva publică Open-Meteo de pe AWS Open Data.
- **Licența:** CC BY 4.0. Permite și uzul comercial, cu condiția ca sursa să rămână menționată. **Nu șterge textul din subsolul site-ului.** Proiectul nu folosește API-ul Open-Meteo, care este gratuit doar pentru uz necomercial.
- **Precizia:** sunt estimări pe celule de circa 25 km, corectate cu altitudinea orașului. Orașele din aceeași celulă au aceeași ploaie: București, Otopeni și Corbeanca.
- **Verificarea cu stațiile meteo (NOAA, 2023–2025):** diferențele care contează sunt, pentru o zi, de la 2 °C; pentru o săptămână, de la 1 °C, 2 zile sau 10 mm de ploaie, 2 zile cu ninsoare; pentru o lună, de la 1 °C și 4 zile cu ploaie sau ninsoare. Pentru o singură zi, ploaia și ninsoarea sunt orientative. Textele sunt în funcția `precizie()` din `site/app.js`.
- **Zilele provizorii:** ultimele circa 6 zile vin din modelul ECMWF IFS și sunt înlocuite automat cu datele finale.
- **Ziua** începe la 00:00, ora României de iarnă (UTC+2), tot anul. Vara, asta înseamnă ora 01:00.
- **Zi cu ploaie:** cel puțin 2 mm. La un prag mai mic, modelul dă prea multe zile cu ploaie foarte slabă. **Zi cu ninsoare:** cel puțin 0,1 cm de zăpadă căzută, chiar dacă se topește.
- **Istoric:** se pot compara anul curent și cei 3 ani dinainte. La 1 ianuarie, cel mai vechi an iese automat.

## Întreținere

- Mediile multianuale nu se schimbă de la o zi la alta. Ca să incluzi și anul 2026, rulează în 2027 `python scripts/normale.py 2026`. Durează câteva minute.
- Pentru un oraș nou, adaugă-l în `scripts/locatii.json` cu coordonate, altitudine, `celula` (centrul celulei ERA5, pe uscat) și `punct_ifs` (punctul din grila ECMWF O1280, pe uscat). Apoi șterge `site/data/stare.json` și rulează `normale.py` și `actualizeaza.py`.
