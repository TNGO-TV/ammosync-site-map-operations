# PaymentCo Stage A — pack

A = AmmoSync takes cards on a PaymentCo-branded checkout.
One merchant: AmmoSync (Four Peaks LLC). Customer pays AmmoSync.
Not Georgia. Not a merchant book. Not buying a bank.

## Companies in order

| # | Company | Job in A |
| --- | --- | --- |
| 1 | US payments counsel | Money-flow memo. Who holds funds, for how many hours. AUP. |
| 2 | PaymentCo (new entity) | Brand and future acquirer. Not the AmmoSync Worker. |
| 3 | Four Peaks LLC / AmmoSync | Merchant one. The MID sits here. |
| 4 | Old Glory Bank | Operating cash. Not the Visa sponsor. |
| 5 | Merrick Bank | First sponsor letter. Already on FFL ISO footers. |
| 6 | Fifth Third | Second letter. Payroc rents them. We want the bank, not Payroc. |
| 7 | Esquire Bank | Third letter. |
| 8 | Pathward | Fourth. |
| 9 | Woodforest / The Bancorp | Backup letters. |
| 10 | Gateway | After a bank says yes. Acquirer pipe first. Akurateco only if we need multi-connect. |
| 11 | PCI QSA | Scoped to that gateway. |

Do not contact as vendors: Payroc, Tactical Payments, Gearfire, Mercury, Brex, Revolut.

## One letter (same week, banks 5–9)

We are standing up PaymentCo as a standalone processor for all legal industries. AmmoSync (Four Peaks LLC) is merchant one. Acceptable use includes licensed firearms and ammunition. We will not hide the MCC. Will you issue AmmoSync a merchant MID and discuss a second BIN as failover? We are not applying as your ISO customer under a rival brand.

## Steps

0. Counsel + one-page flow (card → network → acquirer → AmmoSync account at Old Glory).
1. Form PaymentCo.
2. Open Old Glory operating accounts for AmmoSync and PaymentCo.
3. Send the letter to Merrick, Fifth Third, Esquire the same week. Pathward and backups next day.
4. First written yes → AmmoSync merchant application. Honest MCC.
5. Skin the acquirer gateway as PaymentCo. Do not wait on Akurateco.
6. Settle to the AmmoSync Old Glory account.
7. Bank two MID as failover.
8. Cut Place order / Group Buy / Vault from pc_test_ to live refs. Proven desks stay. Do not recycle owner clicks.
9. Stop. Georgia MALPB, merchant book, buy-a-bank are B and C.

## Done when

A live Visa/MC charge on ammosync.com settles to AmmoSync. PaymentCo name is on the pipe. Shop Rescue remains ACCRUED until B can pay shops.
