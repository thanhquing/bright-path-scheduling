# Demo script (2 minutes)

1. **Problem (15 s):** a student was booked into two places twice last term; tutors get corrections
   and don't know which is real. Mai, who holds it all together, leaves in eight weeks.
2. **Start (15 s):** `docker compose up --build -d --wait` → http://localhost:8080. The API log shows
   the seed's audit: six rows of the real export broke a rule (L008 double booking, L032 Monday…),
   and both cancellations came after the cut-off.
3. **Core flow (60 s):**
   - Wed 4 Mar: the board is rooms × hours on one screen. L008 is amber — open it: "Le Minh Chau
     already has a lesson… [clashes with L007]". The exam pair is one block with two students.
   - Sat 7 Mar → Book a lesson: Pham Duc, R2, Tran Bao Long, 10:00 → refused with the reason.
     13:00 → booked.
   - Fri 6 Mar (final; pinned now is Thu 17:00) → Move Vu Ha My 09:00 R1 → 14:30 R3, "family asked"
     → blue block, "Changed after cut-off — was 09:00 R1".
4. **Quality (15 s):** the integration suite inserts clashing rows *bypassing the app* and Postgres
   refuses them; 26 unit, 24 integration, 29 web, 7 e2e tests; `make verify` green.
5. **Next (15 s):** cancellations with the 4-hour rule on the same model; tutor notifications from the
   change log.
