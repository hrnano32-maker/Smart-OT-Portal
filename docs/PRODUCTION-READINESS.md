# Smart-OT-Portal: readiness review (2026-12-04)

## ห้าม Merge/Deploy จนกว่าจะผ่านรายการด้านล่าง

ชุดแก้ไขนี้เป็น frontend hardening สำหรับทดสอบ ไม่ใช่ระบบ production ที่ปลอดภัยครบถ้วน. Google Apps Script (GAS) ที่ deploy อยู่ไม่ได้อยู่ใน repository นี้ และยังไม่ได้ตรวจหรือแก้โค้ดฝั่งนั้น. หน้า employee ถูกระงับชั่วคราวเพื่อป้องกันการรายงานลายเซ็นสำเร็จเฉพาะเครื่อง. HR login ต้องได้ผลตอบกลับ {ok:true,verified:true} จาก action verify_hr ซึ่งต้อง implement ฝั่ง GAS ก่อน.

## P0: Backend & privacy prerequisites

- เปลี่ยน PIN HR เดิมทันที; ตรวจสอบการเข้าถึง Google Sheets และ GAS deployment. แยก authentication จากข้อมูล public. ใช้บัญชีรายบุคคลหรือระบบ login ของบริษัท, จำกัดสิทธิ์ตาม role และ department, เก็บ credentials ฝั่ง server เท่านั้น, มี rate limit/session expiry.
- ตรวจทุกคำสั่งใน GAS ไม่ใช่เชื่อ role/PIN จาก browser: verify_hr, submit_sheet, hr_update_sheet, hr_approve_sheet, delete_sheet, add_employee, update_employee, delete_employee, seed_employees. verify_hr เป็น compatibility step ไม่ใช่การทดแทน authorization ของทุก endpoint.
- GET ปัจจุบันส่ง employee roster และ sheets ทั้งหมด; ต้องเปลี่ยนเป็น authenticated, role-scoped reads: supervisor เฉพาะแผนกและค้นผู้ช่วยแบบจำกัดข้อมูล, HR ทั้งบริษัท, employee เฉพาะตัวเอง. ห้ามใช้รหัสพนักงานอย่างเดียวเป็น password.
- ป้องกันการส่งซ้ำพร้อมกันด้วย LockService และ idempotency ของ sheetId; ตรวจ employee/date และช่วงเวลาทับซ้อนข้ามแผนกใน lock ก่อนเขียน. การส่งซ้ำหลัง timeout ต้องคืนผลเดิมหรือ conflict โดยไม่เพิ่มแถว. Branch นี้บล็อกคนเดียวกันวันเดียวกันแบบ conservative รวมใบเสริม; HR ต้องกำหนดนโยบายกะหลายช่วงก่อนเปลี่ยนเป็น overlap validation.
- ใช้ server time, timezone Asia/Bangkok; คำนวณชั่วโมง/งวดใหม่จากข้อมูลจริง ไม่เชื่อ hours/status/client timestamps. กำหนดเวลาข้ามเที่ยงคืน/เวลาพักและเพดานชั่วโมงตามนโยบาย HR.
- สำหรับ HR edits ใช้ version/revision และ audit log (ผู้แก้ เวลา เหตุผล ค่าก่อนและหลัง); ห้ามทับใบที่มีคนอื่นแก้แล้ว. ยกเลิกใบแทนการลบถาวร.
- Signature: รับรองโดยหัวหน้า (auto label) ไม่ใช่ลายเซ็นจากพนักงาน. ระบบมือถือใหม่ต้องตรวจ identity, sheetId + employeeId + revision, signature PNG size, consent, server timestamp, immutable audit. ห้ามใช้ date+empId อย่างเดียว. หลังแก้เวลา/สถานะให้ขอรับรองใหม่ตามนโยบาย; read-only หลังอนุมัติ.
- ฝังข้อมูลรายชื่อ/ตัวอย่าง/PIN ใน public Git history แล้ว: ลบจาก branch ใหม่ไม่ลบ history หรือสำเนาเดิม. เจ้าของต้องประเมิน exposure, จำกัดการเข้าถึง repository และ Pages ตามความเหมาะสม, rotate credentials, ทำความสะอาด history อย่างมีแผนหลัง backup, และตรวจ deployed artifact. ห้าม publish HTML snapshot จาก browser.
- Escape ทุกค่าที่มาจากผู้ใช้/ฐานข้อมูลก่อนใช้ innerHTML; ปัจจุบันยังมี dynamic HTML sinks ต้องแก้ต่อ. ใช้ textContent / DOM APIs, CSP, pinned local dependencies.

## งวดและการปิดเงินเดือน

ข้อสมมติจากโค้ดเดิม: รายวัน 26–10 / 11–25; รายเดือน 26–25. HR ต้องยืนยันรายเดือน 26–25 หรือ 1–สิ้นเดือนก่อน production. เก็บ payType ณ วันที่ทำ OT, ไม่ย้อนไปใช้ประเภทปัจจุบันเปลี่ยนยอดเก่า; legacy records ที่ไม่มี payType ให้ตรวจทาน. สรุปทุกประเภทแบบงวดรายวันยังเป็นมุมมองรวม ไม่ใช่ export จ่ายเงินเดือน. แนะนำ export เฉพาะใบ approved ที่ตรวจ scan เข้า/ออกและ OT rate แล้ว, แยก payType, ตรวจ duplicate employee/date, รวมชั่วโมงตามอัตรา, ยืนยันยอดกับ payroll. รายการ approved ไม่ได้หมายความว่าทำ OT จริงโดยอัตโนมัติ.

## Checklist ก่อนเปิดใช้ (staging / ข้อมูลจำลองเท่านั้น)

1. สำรอง Google Sheets และ Apps Script; เก็บ local cache เดิมไว้สำหรับตรวจรายการที่ไม่เคยขึ้น cloud (ห้ามนำเข้าทั้งหมดโดยไม่ตรวจ).
2. สร้าง staging GAS / Sheet แยกจากจริง, ตั้งบัญชี HR / supervisor A / supervisor B / employee. ไม่ใช้ production endpoint ทดสอบ write.
3. PIN ผิด/ไม่มี session ถูกปฏิเสธ; supervisor แก้/ลบ/ดูใบแผนกอื่นไม่ได้ทั้งหน้าเว็บและ API; employee เห็นเฉพาะตนเอง.
4. ทดสอบสองเครื่องส่งพร้อมกันและ retry หลัง timeout, คนเดิมต่างแผนก, duplicate id, ใบเสริมไม่ซ้ำ, วันที่ 10/11/25/26 และข้ามปี, 17:15–20:15 = 3, 17:15–22:15 = 5, เวลาผิด/ข้ามวัน.
5. ตัดอินเทอร์เน็ตก่อนส่ง: ต้องไม่แจ้งสำเร็จ; sync ระหว่างกรอกต้องไม่ทำรายการหาย. Reload/เปลี่ยนแผนกขณะมีร่างยังต้องเพิ่ม confirmation/persistence ที่ปลอดภัยก่อน production.
6. HR แก้และอนุมัติ, ตรวจ audit log, ทดสอบ 2 HR แก้พร้อมกัน. Employee signing บน Android/iPhone ต้องปรากฏที่ HR หลัง refresh และบนเครื่องใหม่; ไม่มี local-only success.
7. ทดสอบ export/print ด้วยข้อมูลจำลอง เทียบยอดรายวัน/รายเดือน/OT rate และรายการสแกนจริง. ตรวจสิทธิ์ Google Sheet และ PWA; ห้าม cache sensitive API responses.
8. ผ่าน automated tests + staging UAT + backup/rollback แล้วจึง merge และ deploy. ตรวจ GitHub Actions และ deployed version. ไม่ได้ดำเนินการกับข้อมูลจริงในการ review นี้.

## Test commands

Run `node --test tests/ot-readiness.test.cjs` from the repo root. Tests check inline script syntax, payroll boundary helpers, basic time validation and selected source guards; they do not prove backend authorization, actual browser UI or concurrency.
