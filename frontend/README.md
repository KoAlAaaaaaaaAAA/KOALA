# KOALA – Frontend

Frontend aplikacji konkursowej KOALA (KOmbinatoryka, Algorytmika i LOgika), stworzony w Next.js, React i TypeScript. Aplikacja obsługuje strefę nauczyciela (rejestracja, logowanie, zarządzanie drużynami i kontami uczniów), strefę ucznia oraz panel administratora.

Frontend komunikuje się z backendem NestJS przez trasy proxy Next.js API (`/api/...`).

## Technologie

- Next.js 16 (App Router)
- React 19
- TypeScript
- CSS Modules / globalny CSS
- REST API
- JWT (przechowywany w ciasteczkach `HttpOnly`)

## Uruchomienie

1. Przejdź do katalogu frontend:

```bash
cd frontend
```

2. Zainstaluj zależności:

```bash
npm install
```

3. Utwórz plik `.env.local` i dodaj:

```env
BACKEND_API_URL=http://localhost:3000/api
```

4. Uruchom aplikację:

```bash
npm run dev -- -p 3001
```

Aplikacja będzie dostępna pod adresem:

http://localhost:3001

Do działania wymagany jest uruchomiony backend NestJS na porcie 3000.

## Funkcjonalności

### Konta i uwierzytelnianie

- **Rejestracja nauczyciela** (`/register`) – formularz rejestracji z walidacją danych i akceptacją regulaminu / RODO.
- **Logowanie nauczyciela i administratora** (`/login`) – logowanie e-mailem i hasłem z przekierowaniem odpowiednim dla roli (`/dashboard` lub `/admin`).
- **Weryfikacja e-mail** (`/weryfikacja-email`) – aktywacja konta na podstawie tokenu z linku oraz możliwość ponownego wysłania wiadomości weryfikacyjnej.
- **Reset hasła** (`/nie-pamietam-hasla`, `/reset-hasla`) – zgłoszenie prośby o link resetujący oraz ustawienie nowego hasła.
- **Klauzula RODO** (`/rodo`) – strona z informacjami o przetwarzaniu danych osobowych.

### Strefa nauczyciela

- **Panel nauczyciela** (`/dashboard`) – dane zalogowanego opiekuna oraz szybki dostęp do drużyn.
- **Zarządzanie drużynami** (`/dashboard/teams`, `/dashboard/teams/new`, `/dashboard/teams/[id]`) – tworzenie drużyn w kategoriach wiekowych, zmiana nazwy i usuwanie drużyny, dodawanie uczniów (z jednorazowym wyświetleniem loginu i hasła tymczasowego) oraz usuwanie uczniów.

### Strefa ucznia

- **Logowanie ucznia** (`/student/login`) – logowanie loginem nadanym przy dodaniu do drużyny.
- **Ustawienie / zmiana / reset hasła** (`/student/set-password`, `/student/change-password`, `/student/reset-password`) – wymuszona zmiana hasła jednorazowego po pierwszym logowaniu oraz zmiana/reset hasła ucznia.
- **Panel ucznia** (`/student/dashboard`) – podgląd własnej drużyny, szkoły, kategorii i członków.

### Panel administratora (`/admin`)

- **Widok tabeli i drzewa struktury uczestników** – zakładki:
  - **Drużyny i składy** – tabela wszystkich zarejestrowanych drużyn (`Nazwa drużyny`, `Kategoria`, `Liczba członków`, `Przypisany Nauczyciel`, `Status`) z możliwością rozwinięcia składu drużyny (uczniów).
  - **Nauczyciele i drużyny** – zbiórcza lista nauczycieli i przypisanych im drużyn z rozwijanym drzewem `Nauczyciel → Drużyny → Uczniowie`.
  - **Szkoły** – zestawienie zgłoszonych szkół z liczbą nauczycieli, drużyn i uczniów oraz szybkim przejściem do nauczycieli danej szkoły.
- **Filtry, wyszukiwarka i paginacja** – wyszukiwanie po nazwie drużyny, danych nauczyciela, szkole lub loginie/imieniu ucznia, filtrowanie po kategorii wiekowej i statusie, sortowanie oraz paginacja wyników.
- **Szczegóły wybranego uczestnika i moderacja konta** – wysuwany panel szczegółów nauczyciela lub ucznia (`GET /api/admin/users/:id`) z opcją ręcznej dezaktywacji konta naruszającego regulamin (z opcjonalnym powodem) oraz jego przywrócenia.

## Integracja z backendem

Trasy Next.js (`/api/...`) przekazują żądania do backendu NestJS (`BACKEND_API_URL`) i przechowują tokeny JWT w ciasteczkach `HttpOnly` (`koala_access_token` dla nauczyciela/admina oraz `koala_student_token` dla ucznia).

| Obszar | Endpointy frontendowe (Next.js) | Opis |
| --- | --- | --- |
| Autoryzacja (nauczyciel/admin) | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `GET /api/auth/me`, `POST /api/auth/logout` | Rejestracja, logowanie, weryfikacja e-mail, profil i wylogowanie |
| Reset hasła | `POST /api/password-reset/request`, `POST /api/password-reset/verify`, `POST /api/password-reset/confirm` | Wysłanie linku, weryfikacja tokenu i ustawienie nowego hasła |
| Drużyny | `GET/POST /api/teams`, `GET /api/teams/categories`, `GET/PATCH/DELETE /api/teams/:id`, `POST /api/teams/:id/students`, `DELETE /api/teams/:id/students/:studentId` | Zarządzanie drużynami i kontami uczniów przez nauczyciela |
| Uczeń | `POST /api/student/login`, `POST /api/student/logout`, `POST /api/student/password`, `GET /api/student/me` | Logowanie, zmiana hasła i profil ucznia |
| Panel administratora | `GET /api/admin/categories`, `GET /api/admin/schools`, `GET /api/admin/teachers`, `GET /api/admin/teams`, `GET /api/admin/users/:id`, `POST /api/admin/users/:id/deactivate`, `POST /api/admin/users/:id/reactivate` | Podgląd szkół, nauczycieli, drużyn i uczestników, filtrowanie oraz dezaktywacja/reaktywacja kont |

## Testowanie i weryfikacja

- Podczas lokalnego testowania bez skonfigurowanego `RESEND_API_KEY` linki aktywacyjne i resetu hasła wypisywane są w logach backendu NestJS.
- Konto administratora można utworzyć skryptem backendowym (szczegóły w [backend/README.md](../backend/README.md)).
- Sprawdzenie typów, lintera i buildu produkcyjnego:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

### Testy jednostkowe (Vitest)

```bash
npm test             # jednorazowo (tak jak w CI)
npm run test:watch   # w trybie obserwowania zmian
```

Testy w `tests/unit/` nie potrzebują backendu (`fetch` jest podmieniany). Sprawdzają funkcje pomocnicze (`admin-helpers`, `lib/*`), trasy proxy API Next.js (whitelista endpointów, ochrona przed obcym `origin`, ciasteczka sesji `HttpOnly`, kasowanie sesji przy 401 i dezaktywacji) oraz komponenty w jsdom: walidację formularzy logowania, rejestracji, hasła ucznia i nowej drużyny, przekierowania panelu ucznia i wylogowanie.

### Testy E2E (Playwright)

Testy w katalogu `e2e/` klikają po prawdziwej aplikacji (frontend + backend + baza), w przeglądarce Chromium:

```bash
docker compose up -d --build      # w katalogu głównym repozytorium
cd frontend
npx playwright install chromium   # jednorazowo
npm run test:e2e                  # albo npm run test:e2e:ui (tryb interaktywny)
```

Obejmują rejestrację i aktywację konta nauczyciela (także ponowne wysłanie linku), logowanie (także administratora), reset hasła nauczyciela i ucznia, ochronę stron wymagających zalogowania, zakładanie drużyn i kont uczniów, pierwsze logowanie ucznia ze zmianą hasła jednorazowego, zmianę hasła z panelu ucznia, panel administratora (zakładki, wyszukiwanie, filtry, szczegóły, dezaktywacja i przywracanie kont nauczyciela i ucznia) oraz stronę RODO.

Osobny projekt `edycje` (`e2e/edycje.spec.ts`, KOALA-145) sprawdza edycje konkursu (KOALA-17): aktywacja nowej edycji archiwizuje drużyny poprzedniej bez ich usuwania i bez wylogowania nauczyciela i ucznia, drużyna zgłoszona bez aktywnej edycji dołącza do najbliższej aktywowanej, a panel administratora pokazuje i filtruje drużyny według edycji. Edycje zakłada i przełącza organizator przez API backendu (`E2E_API_URL`, domyślnie `http://localhost:3000/api`). Projekt uruchamia się po pozostałych testach, bo zmienia aktywną edycję wspólną dla wszystkich drużyn.

- Linki z e-maili (aktywacja, reset hasła) testy wystawiają bezpośrednio w bazie, a konta administratora i organizatora zakładają w niej same.
- Edycje testowe (nazwy od `E2E `) są usuwane po testach, a aktywna edycja i drużyny bez edycji z lokalnej bazy wracają do stanu sprzed testów.
- Wszystkie konta testowe mają adresy `@e2e.koala.test` i są usuwane przed testami i po nich – pozostałe dane w lokalnej bazie zostają.
- Zmienne: `E2E_BASE_URL` (domyślnie `http://localhost:3001`), `E2E_DATABASE_URL` (domyślnie baza z `docker-compose.yml` na porcie 5433).
- Raport z nieudanych testów (zrzuty ekranu, ślady): `npx playwright show-report`.

## Struktura projektu

```text
frontend/
├── e2e/                            # Testy E2E (Playwright), pomocnicze dane w e2e/support/
├── tests/unit/                     # Testy jednostkowe (Vitest)
├── src/
│   ├── app/
│   │   ├── admin/                  # Panel administratora (tabela/drzewo, filtry, szczegóły uczestnika)
│   │   ├── api/
│   │   │   ├── admin/[[...path]]/  # Proxy do endpointów /api/admin/*
│   │   │   ├── auth/               # Proxy uwierzytelniania i sesji nauczyciela/admina
│   │   │   ├── password-reset/     # Proxy resetu hasła
│   │   │   ├── student/            # Proxy sesji i profilu ucznia
│   │   │   └── teams/[[...path]]/  # Proxy zarządzania drużynami
│   │   ├── dashboard/              # Panel nauczyciela i zarządzanie drużynami
│   │   ├── login/                  # Logowanie nauczyciela/administratora
│   │   ├── register/               # Rejestracja nauczyciela
│   │   ├── nie-pamietam-hasla/     # Formularz zgłoszenia resetu hasła
│   │   ├── reset-hasla/            # Ustawienie nowego hasła po resecie
│   │   ├── weryfikacja-email/      # Aktywacja konta z linku e-mail
│   │   ├── student/                # Logowanie, zmiana hasła i panel ucznia
│   │   ├── rodo/                   # Klauzula informacyjna RODO
│   │   ├── globals.css
│   │   ├── management.module.css
│   │   └── layout.tsx
│   ├── components/
│   │   ├── forgot-password-form.tsx
│   │   └── logout-button.tsx
│   └── lib/
│       ├── auth-client.ts
│       ├── backend.ts
│       ├── koala-client.ts
│       ├── koala-server.ts
│       └── koala-types.ts
├── package.json
└── next.config.ts
```
