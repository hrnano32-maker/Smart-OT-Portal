# Smart OT Portal V2 — คู่มือเปิดใช้งานและทดสอบ

รุ่นนี้แทนที่หน้าเดิมด้วย UI ที่ไม่ฝังรายชื่อจริงหรือ PIN และเพิ่ม backend/Code.gs ใหม่. ใช้ GitHub Pages + Google Sheets/Apps Script เดิมในเชิงสถาปัตยกรรม แต่ไม่ต่อกับ deployment เดิมอัตโนมัติ เพราะโค้ด Apps Script เดิมไม่สามารถตรวจสอบได้จาก repository. ไม่ย้ายข้อมูลเก่าโดยอัตโนมัติ.

## ติดตั้งฐานข้อมูลทดสอบครั้งเดียว (เจ้าของบัญชี Google)

1. สร้าง Google Spreadsheet **ใหม่และเป็นส่วนตัว** ชื่อ Smart OT V2. ห้ามเปิดแชร์ Anyone with the link สำหรับไฟล์ฐานข้อมูล. เปิด Extensions > Apps Script.
2. วางโค้ดจาก backend/Code.gs ใน Code.gs. ตั้ง timezone Asia/Bangkok ใน Project settings; manifest ตัวอย่างอยู่ที่ backend/appsscript.json.
3. เปิด Spreadsheet ไว้และรัน setupPortal จากตัวแก้ไข Apps Script. อนุมัติสิทธิ์ Google ตามที่ระบบร้องขอ. จะสร้าง OT_Employees_v2, OT_Records_v2, OT_Signatures_v2 พร้อม header. ถ้า dialog ไม่แสดง ให้ตรวจว่าเป็น container-bound script และเปิด spreadsheet ในบัญชีเจ้าของ.
4. รัน issueAccount เพื่อสร้างบัญชี HR (role: hr). เก็บ username/password ที่แสดงเป็นความลับ. สร้างบัญชี supervisor รายบุคคลโดยระบุชื่อแผนกให้ตรงทะเบียน; employee ต้องเพิ่มทะเบียนก่อนแล้วระบุรหัสพนักงาน. เปลี่ยนรหัสโดยรัน issueAccount ซ้ำและยืนยัน, ระงับบัญชีด้วย disableAccount. รหัสเป็นแบบสุ่มความยาวสูง ไม่มี PIN ในหน้าเว็บ.
5. Deploy > New deployment > Web app. Execute as: Me; Who has access: Anyone (หากนโยบาย Google อนุญาต). เฉพาะ endpoint เว็บที่เปิดให้เข้าถึงได้ ไม่ใช่ Spreadsheet. ทุก API ยกเว้น health/login ต้องใช้ session ที่ตรวจสิทธิ์; doGet ไม่คืนข้อมูลพนักงาน. ตรวจ deployment จากบัญชีอื่น. หาก Workspace ไม่อนุญาต anonymous access ให้หยุดและใช้แนวทางยืนยันตัวตนขององค์กรแทน.
6. คัดลอก URL ที่ลงท้าย /exec ไปใส่ในหน้า Smart OT V2 > ตั้งค่าการเชื่อมต่อ (HR). URL นี้ไม่ใช่รหัสผ่าน แต่ควรกำหนด DEFAULT_ENDPOINT ใน index.html จาก deployment ที่ยืนยันแล้วเพื่อให้ทุกเครื่องเปิดลิงก์เดียวกันได้. ระหว่างทดสอบอย่าส่งข้อมูลพนักงานจริงไปยัง URL ที่ไม่ได้ยืนยัน.
7. เข้าด้วยบัญชี HR เพิ่มทะเบียนพนักงานจำลองก่อน. สร้าง supervisor A, B และ employee แล้วทดสอบการทำงานครบตามขั้นตอนด้านล่าง. ยืนยันงวดจริงกับ HR ก่อน import ข้อมูล. ไม่ใช้ข้อมูลจาก Git history เป็นแหล่ง master.

เอกสาร Google: https://developers.google.com/apps-script/guides/web และ https://developers.google.com/apps-script/manifest/web-app-api-executable

## ขั้นตอนใช้งาน

- หัวหน้าเข้าสู่ระบบเห็นทะเบียนแผนกตนเอง, เพิ่มพนักงานช่วยงานโดยค้นรหัส, ติ๊กทำ/ไม่ทำ, ตั้งเวลา, ส่งใบ. ได้สถานะ submitted หลัง server ยืนยันเท่านั้น. ร่างอยู่ในหน่วยความจำของแท็บและไม่บันทึกข้อมูลส่วนบุคคลลง localStorage; การปิด/รีโหลดอาจเสียร่าง (มี browser warning เมื่อมีการเปลี่ยน).
- HR เปิดใบ > HR แก้ไข > ตรวจเวลา IN/OUT จริงและติ๊กตรวจสแกนแล้วสำหรับแต่ละคน > ระบุเหตุผล > บันทึก > อนุมัติ. ถ้าแก้ไขใบ approved จะกลับ submitted เพื่ออนุมัติใหม่. การยกเลิกไม่ลบข้อมูล. แถว event log เก็บทุก revision/ผู้กระทำ/เวลา/เหตุผล. ไม่แก้ event log โดยตรง.
- พนักงานใช้บัญชีของตนเองดูเฉพาะใบที่มี OT ของตนเองและกดยืนยันรับทราบ. การยืนยันผูกกับใบ+รหัส+contentRevision. ถ้าแก้ใบต้องรับทราบใหม่. นี่คือ electronic acknowledgement ไม่ใช่ภาพลายเซ็นลายมือ; การแสดงชื่ออัตโนมัติเป็นการรับรองของผู้ส่ง ไม่ใช่การเซ็นแทนพนักงาน.
- CSV แยก daily/monthly และส่งออกเฉพาะใบ approved ที่ตรวจเวลาจริงแล้ว โดยใช้ประเภทพนักงาน ณ วันที่สร้างใบ. เลือกงวด/แผนกให้ถูกต้องก่อน export; ตรวจเทียบโปรแกรมเงินเดือนอีกครั้ง.
- งวดที่ใช้เป็นค่าเริ่มต้น: รายวัน 26–10 และ 11–25; รายเดือน 26–25. ถ้าบริษัทใช้รายเดือน 1–สิ้นเดือน ต้องปรับก่อนเปิดใช้งาน. ช่วง OT ข้ามเที่ยงคืนยังไม่รองรับ; จำกัด 12 ชั่วโมงต่อรายการเพื่อให้ HR ตรวจสอบ. ป้องกันพนักงานซ้ำวันเดียวกันแม้ต่างแผนก (ไม่รองรับหลายช่วงในวันเดียวกันจนกว่าจะกำหนดกฎเวลาทับซ้อน).

## ทดสอบก่อนใช้งานจริง (ข้อมูลจำลองเท่านั้น)

- GitHub Actions รัน node --test tests/ot-readiness.test.cjs ตรวจ syntax, วันที่ไทย/งวดข้ามปี, ชั่วโมง, การยืนยันตัวตนและขอบเขตข้อมูล, การ retry, การซ้ำข้ามแผนก, revision, การอนุมัติ, การรับทราบ และ historical payType ด้วย mock Apps Script. ไม่ใช่การทดสอบจริงกับ GAS, browser หรือ Google Sheets.
- ทดสอบ deployment จริง: Chrome desktop, Android, iPhone; login/logout, รหัสผิด, session หมดอายุ, endpoint redirect/CORS, ขาดอินเทอร์เน็ตและ retry, สองเครื่องส่งพร้อมกัน, HR แก้ไขพร้อมกัน, สิทธิ์อ่าน/เขียนข้ามแผนก, การพิมพ์, CSV, การกดรับทราบจากเครื่องอื่น.
- ข้อมูลเดิมที่อาจอยู่ใน local cache/Google Sheets ให้สำรองและตรวจแยก; ห้าม copy event history ตัวอย่างเข้าฐานข้อมูลใหม่.
- ตรวจ performance หลังมีข้อมูลจำนวนมาก; ปัจจุบันอ่าน event log ล่าสุดจาก Sheet ทุกครั้ง เหมาะกับการทดลอง/องค์กรขนาดเล็ก แต่ต้อง benchmark และวางแผน archive/backup โดยไม่ทำให้ประวัติหาย. CacheService session และ rate limiting เป็น best-effort; หากต้องการความพร้อมระดับสูงควรใช้ identity provider และ database ที่รองรับ transaction/monitoring มากกว่า.
- หน้าใหม่รองรับมือถือ แต่ไม่ใช่ PWA แบบ offline install เต็มรูปแบบ, ไม่ได้คงฟอร์ม A4/โลโก้เดิมแบบ pixel-perfect, ไม่มีภาษาพม่าในรุ่นนี้ และยังไม่มี import CSV ทะเบียนจำนวนมาก. ตรวจความต้องการเหล่านี้ก่อน rollout.
- Repository เดิม public มีข้อมูลพนักงานและ PIN ใน Git history/Pages เดิม. การลบไฟล์จาก revision ใหม่ไม่ลบประวัติหรือสำเนาเก่า: เจ้าของควร rotate PIN เดิม, ตรวจและปิด deployment เดิมที่ไม่ปลอดภัย, จำกัดการแชร์, ประเมินการล้างประวัติ Git พร้อม backup. อย่าเปิดไฟล์ Sheet ให้สาธารณะ.

**สถานะ:** Source code V2 และ tests อยู่ใน GitHub. ต้อง deploy Apps Script จริงและผ่าน UAT ก่อนใช้ข้อมูลพนักงานจริง. ไม่ได้แก้หรือลบ Spreadsheet เดิมในงานนี้.
