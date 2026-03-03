PLAN BRYGAD (Electron, offline) – v0.2
=====================================

Dodane / poprawione:
- Panel zadań na dole (przewijany) + suwak (resizer).
- Zadania znikają z puli po DnD do zespołu (i można je przeciągnąć z powrotem do puli).
- Edycja + usuwanie: ludzie i zadania (UI).
- Naprawione przyciski: Dodaj budowę, Dodaj zespół, Drukuj.
- Druk: 1 budowa = 1 PDF = 1 strona A4; STATUS to pole wykropkowane do wpisu długopisem.

Uruchomienie:
npm install
npm start

Stan roboczy:
~/Library/Application Support/plan-brygad/stan_roboczy.json

PDF-y:
Dokumenty/PlanBrygad_exports


v0.3.0: Etap 1+2: zadania per budowa, eksport PDF do ./exports z timestampem, naprawa wydruku (render po załadowaniu danych), usuwanie zadania z zespołu, scroll zadań w zespole, usunięty reset, edycja/usuwanie budów.
