/**
 * طلبات المناديب — استقبال طلبات السلف والشكاوى
 * الكود ده بيتلصق في Google Sheet (Extensions ← Apps Script).
 * أول مرة: شغّل الدالة setup مرة واحدة، وبعدين Deploy ← New deployment ← Web app
 *   Execute as: Me   —   Who has access: Anyone
 */

const SS_ID = '';   // رقم الشيت (من رابطه بين /d/ و /edit) — لو الكود متربط بالشيت من Extensions سيبه فاضي
const SHEET = 'الطلبات';
const ss_ = () => SS_ID ? SpreadsheetApp.openById(SS_ID) : SpreadsheetApp.getActive();
const HEAD = ['رقم الطلب', 'التاريخ', 'النوع', 'رقم الإقامة', 'الاسم', 'المنصة / الحساب', 'المشرف', 'المدينة', 'الجوال',
  'المبلغ', 'السبب / نوع الشكوى', 'التفاصيل', 'الحالة', 'رد الإدارة', 'تاريخ الرد', 'رمز التحقق', 'رد بواسطة', 'الترجمة للعربي', 'سجل الردود', 'المرفقات', 'مرفقات الرد', 'السماح برد المندوب', 'ردود المندوب', 'مرفقات المندوب', 'القسم المختص'];
// الشيت لازم يكون فيه أعمدة كفاية لكل العناوين
const reqSh_ = () => { const sh = ss_().getSheetByName(SHEET), m = sh.getMaxColumns(); if (m < HEAD.length) sh.insertColumnsAfter(m, HEAD.length - m); return sh; };
// ترجمة تلقائية للعربي لأي نص مكتوب بلغة تانية (إنجليزي / بنغالي / أوردو ...)
function tr_(s) {
  s = String(s || '').replace(/\n?الآيبان:[^\n]*/, '').trim(); if (!s) return '';
  const ar = (s.match(/[\u0621-\u064A]/g) || []).length, other = (s.match(/[A-Za-z\u0900-\u09FF]/g) || []).length;
  if (other <= ar || other < 3) return '';
  try { return LanguageApp.translate(s, '', 'ar'); } catch (x) { return ''; }
}
const STATUSES = ['جديد', 'تحت المراجعة', 'تمت الموافقة', 'مرفوض', 'تم الحل', 'تم الإغلاق', 'مطلوب تعديل'];   // «تم الإغلاق»: اقتراح أو سؤال اترد عليه ومش محتاج حل   // «مطلوب تعديل» لطلبات تحديث البيانات بس
const ADMIN_PASS = 'غيّر-الكلمة-دي';   // ⚠️ اكتب هنا كلمة سر صفحة الإدارة (8 حروف أو أكتر)
const VIEW_PASS = '';   // كلمة سر للإدارة: يشوفوا الطلبات بس من غير ما يغيروا حاجة (تقدر تغيرها، 8 حروف أو أكتر)
const LEGAL_PASS = '';   // كلمة سر الشؤون القانونية: بيشوفوا الشكاوى بس ويردّوا عليها (8 حروف أو أكتر)
const LEGAL_USERS = {};  // كلمة سر لكل موظف في الشؤون القانونية علشان يبان مين رد: { 'كلمة السر': 'الاسم' } (8 حروف أو أكتر) — المندوب بيشوف «الشؤون القانونية» بس
// أقسام الشكاوى: كل نوع شكوى بيروح للقسم المختص بيه، وكل موظف بيشوف شكاوى قسمه بس ويرد عليها.
// «قسم الشكاوى» (comp) بيستقبل كل الشكاوى ويقدر يحوّل أي شكوى لقسم تاني، والإدارة كمان. المندوب بيشوف كل الردود باسم «قسم الشكاوى».
const DEPTS = { comp: 'قسم الشكاوى', fin: 'قسم المالية', move: 'قسم الحركة', legal: 'شكاوى المشرفين', app: 'قسم التطبيقات والحسابات', mgr: 'شكاوى قسم الحركة' };
const DEPT_OF = { 'الراتب': 'fin', 'خصم أو مديونية': 'fin', 'البنزين / الشريحة': 'move', 'السيارة': 'move', 'المشرف': 'legal', 'التطبيق / الحساب': 'app', 'شكوى من قسم الحركة': 'mgr' };   // أي نوع تاني (زي «أخرى») بيروح لقسم الشكاوى
const STAFF = {};      // موظفين الأقسام: { 'كلمة السر': ['الاسم', 'القسم', 'الإيميل'] } — القسم واحد من: comp / fin / move / legal / app / mgr (كلمة السر 8 حروف أو أكتر)
                       // الإيميل اختياري: لو موجود بيوصله تنبيه بكل شكوى جديدة لقسمه أو محالة لقسمه (وقسم الشكاوى بيوصله تنبيه بكل الشكاوى)
function deptMail_(dep, subj, body, only) {
  const to = [...new Set(Object.values(STAFF).filter(s => s && s[2] && /@/.test(s[2]) && (s[1] === dep || (dep === 'move' && s[1] === 'mgr') || (!only && s[1] === 'comp'))).map(s => String(s[2]).trim()))];
  if (!to.length) return; let url = ''; try { url = ScriptApp.getService().getUrl() + '?page=admin'; } catch (x) {}
  try { MailApp.sendEmail(to.join(','), subj, body + (url ? '\n\nافتح صفحة الإدارة: ' + url : '')); } catch (x) {}
}
// الشكوى بتفضل عند قسم الشكاوى لحد ما يحيلها؛ DEPT_OF بيحدد القسم «المقترح» بس
const deptOf_ = r => DEPTS[String(r[24] || '')] ? String(r[24]) : 'comp';
// مين يشوف الطلب: الإدارة الكل، المشرفين السلف، الموارد البشرية كل الشكاوى، والأقسام شكاوى قسمهم (وقسم الشكاوى كل الشكاوى)
const MOV_KINDS = ['فتح شريحة بنزين جديدة', 'بدل فاقد للشريحة', 'إيجار سيارة', 'تسليم سيارة', 'زيادة ليمت الشريحة'];   // طلبات الحركة: بتروح لقسم الحركة بس
const canSee_ = (role, dep, r) => role === 'ads' ? false : role === 'admin' || role === 'view' ? true : r[2] === 'طلب حركة' ? role === 'dept' && (dep === 'move' || dep === 'mgr') : role === 'dept' && dep === 'mgr' && r[2] === 'شكوى' && (deptOf_(r) === 'move' || deptOf_(r) === 'mgr') ? true : role === 'sup' ? r[2] === 'سلفة' : role === 'hr' ? r[2] === 'شكوى' : role === 'dept' && dep === 'comp' && (r[2] === 'تحديث بيانات' || r[2] === 'آيبان') ? true : r[2] === 'شكوى' && (dep === 'comp' || deptOf_(r) === dep);   // قسم الشكاوى (فارس) كمان بيطّلع ويرد على تحديث البيانات
const HR_USERS = {};     // الموارد البشرية: كلمة سر لكل موظف { 'كلمة السر': 'الاسم' } (8 حروف أو أكتر) — بيشوفوا الشكاوى بس ويردّوا عليها، والمندوب بيشوف «الموارد البشرية»
const SUP_PASS = '';     // كلمة سر المشرفين: بيشوفوا طلبات السلف وقرار الإدارة فيها بس (عرض فقط) — 8 حروف أو أكتر
// مرفقات الطلبات (صور / PDF): بتتحفظ في فولدر خاص على Google Drive، ومحدش بيفتحها غير اللي ليه صلاحية من صفحة الإدارة
const ATT_MAX = 3, ATT_BYTES = 2 * 1024 * 1024, ATT_DIR = 'مرفقات طلبات المناديب';
const ATT_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
function attDir_() { const pr = PropertiesService.getScriptProperties(); const id = pr.getProperty('ATT_DIR');
  if (id) { try { return DriveApp.getFolderById(id); } catch (x) {} }
  const f = DriveApp.createFolder(ATT_DIR); pr.setProperty('ATT_DIR', f.getId()); return f; }
// شغّلها مرة واحدة من المحرر (تشغيل) علشان توافق على صلاحية Google Drive وتعمل فولدر المرفقات
function setupAttachments() { const f = attDir_(); Logger.log('فولدر المرفقات: ' + f.getUrl()); }
// بيتأكد إن الملف فعلًا صورة أو PDF (من أول بايتات الملف مش من الاسم بس) وحجمه أقل من 2 ميجا
function attCheck_(files) {
  if (!files) return { ok: true, list: [] }; if (!Array.isArray(files) || files.length > ATT_MAX) return { ok: false, err: 'attn' };
  const list = [];
  for (const f of files) { const t = String(f && f.t || ''); if (!ATT_TYPES[t]) return { ok: false, err: 'atttype' };
    let bytes; try { bytes = Utilities.base64Decode(String(f.d || '')); } catch (x) { return { ok: false, err: 'atttype' }; }
    if (!bytes.length || bytes.length >= ATT_BYTES) return { ok: false, err: 'attsize' };
    const h = bytes.slice(0, 4).map(b => b & 255), magic = t === 'application/pdf' ? h[0] === 0x25 && h[1] === 0x50 && h[2] === 0x44 && h[3] === 0x46 : t === 'image/png' ? h[0] === 0x89 && h[1] === 0x50 : t === 'image/jpeg' ? h[0] === 0xFF && h[1] === 0xD8 : h[0] === 0x52 && h[1] === 0x49;
    if (!magic) return { ok: false, err: 'atttype' };
    list.push({ t, bytes, n: clean_(f.n, 80).replace(/[\\/:*?"|]/g, '_') || 'ملف' }); }
  return { ok: true, list };
}
const NOTIFY = true;          // يبعتلك إيميل مع كل طلب جديد
const MAX_PER_DAY = 3;
// المناديب اللي مش على كفالة الشركة: النظام مقفول عليهم (بصمة رقم الإقامة)
const BLOCKED_SP = '001844370631,00a8cc727bad,02e3fc914912,07c83fe877f7,095b1873dcb2,126f8113bb3e,138d147e715b,187ba2696961,1a963f0b5a48,1a9b2e107c97,1f67571a31b9,2106edae16e6,228fee9dab5c,29f710930ab5,2f3be5f51109,30c379c7156e,339666080f8f,3c5f6817e130,4074f0881ca4,42ef41b6913e,450eea46c193,45fd3b11b3eb,4a62a00b8e65,4b8f492b70f3,4efb1b1f158f,542d4ef2a6df,569565b8a8f0,584c7c3df38e,626913b73517,62d69030242d,65bcde19b8b2,668b3b30a3d1,67618fa78f32,67c9aaaef72a,682594225daa,685b780146d2,6907b364ec28,6f142287ecb2,73152fa182e3,7b864a82cddb,7b8fafac7ef2,7ca7bb6e7300,7fa6f882db9b,7fc9c1945bde,81bcf20f5395,852e583ddf28,8a09bc33c095,8af82a2f13e5,8e89e29e4508,8ed3a750fc84,939805f0fd11,96532726489e,988a36970a08,997e161f5792,9aa0be112459,9c78963efc1b,9c84a70b4555,9fe2d39aa793,a1f0cd458840,a3a324097a02,a4b464b24171,a8f9066bef57,aa2af60c751d,ab806a45beb0,ac6bc9848e57,aec2ca528613,b65fefb091ea,bbece8e596dc,c7258b851caa,cca368267764,ce7e67688cd9,ce8ddf8f73b9,dd7303442399,dd78deb83f0e,defb2f12973e,e3b91cf22b0d,e5dc36396cce,e70efdc93bbd,eb760a553a5f,f15d4989a6ae,f56ec76082ac,f5c225516da9,f6e2597cf096,fa0007113ce2'.split(',');
// المقيمين النشطين على كفالتنا (من شيت «المقيمين النشطين» 03-12-2026): أي حد مش في القايمة دي النظام مقفول عليه
const ACTIVE_SP = 'f643deb48556,007a4b61f88a,00a7c8e6b45e,00d41ba2d6e0,02362817f709,02fb0631177f,030f913240b8,031259f2a272,0315e4797b48,0333cc3fea53,04387a5e9ea5,05b9c8a49a43,0622c72b65ca,07a4958540ff,08160214b172,083cd3110c32,0846b8508434,086e3709048e,087d1c85c7c0,08917d187eb0,0921fb6b9a90,097ee000c6e7,0aaf24c6815f,0b302a0998cc,0cc56a199dc1,0db5fdd41617,0e0c46716672,0ea764e9e12b,0f1948b3fc9a,0fb37a7ac180,11bdec3d0493,121fbb517d75,122a4be2045a,123c7d4ff669,12490c604113,126f8113bb3e,1358b2561925,1427e80f3462,1454337cb0c9,1455a918b7f1,151fc592e4cb,1642d8553563,1658b2b50b25,170b6cae6c5d,1736486fe4ae,176b24823410,18a714ff8d2e,193c85522a48,196bc3499fbf,1a5e89615e75,1a9b2e107c97,1afc462dfe41,1b61cd27b196,1b6dd6a559e6,1b8552899ae8,1be5f1e33446,1c0a73e869a5,1c2692f0c1bd,1c3265e27c11,1d8c091deec4,1de32d417b35,1e41c105a1c1,1e73af775165,1f9a782625be,1fc1b58432fc,20487f328138,20aa17eccd37,20b21efaa8c7,21560a2d2837,2186096619eb,22f30cb7f247,23314d45886b,236f8f6a46aa,23d616b86479,241eb4e5d76a,244fac3df8f2,252bbbb6f9db,253981bc14b7,2579931da7db,2617a329deca,2643982a1944,267b7839a998,26fe2134a670,2816c88ba381,28c527e5d63f,2a19197a78bc,2a1a88b090c9,2ad986bcaf2c,2b98313109a8,2c528ad150a4,2c725f86f109,2d1db5d83a5d,2d93b1575f1e,2df2cb78628d,2e9caf03973d,2e9dd57f1bad,2f163cf5389e,2f9080b6eca9,305071d72937,30a1eb7cf792,30bee9297557,31a72c504dcc,3289be4a6396,330ea41d1ffa,3312ac29fac0,3375871600a8,347719f32c70,35d94d4c0f2e,362a560161dd,363ef21a9bcb,367b2062a4fd,3681fec8e68a,368bfe63aae5,385e25386d28,38a8f03e30b3,393c64dac492,39f9920de118,3b4108c1fa5d,3be8b8f0e176,3c06af27e332,3c9698af4476,3d5e9aad5650,3d7093887017,3dc42847292c,3ef076205668,3f433db5cee7,3f4c57622e98,401fe63dc42f,4034a1c1f28b,4093773cf231,40cdad1e6e13,4149f4214e11,415c35c63e03,42286a352d2f,42d3929dd8e5,42e979e0655e,440acf70f721,4426d38b35e6,4433843a4643,447349139a83,4537f541dfcd,472ac9a59e59,48049b5d7d4d,489f0f0e3bed,48bc323ad38d,48fc2eaea6a6,4935ce6c953e,49e5db7f9189,4b2b68b7f547,4b556b3c9c1e,4b971f6bb903,4bf129f1343b,4c0bcc081aec,4cbd83a147ce,4cd7614e46ff,4dbb257e6adb,503f10da9cc0,505e43f860cf,51d0e7b19859,526094d899bc,52777f7520ae,5352c2c6a8b8,53f0efbb205f,54e681bc2580,55baf6aec3ed,563c53902657,564b4fbcbcaf,56746ba034fd,5734bfa5de11,5827b63680bb,58418a820e56,5856462f085c,590a967ded25,590d2e5aa6c9,598e30587d1d,59ccc817f37f,59cd5febe2a9,59d34f7314b3,5a488ec0bceb,5a5321e13e0d,5baf05942ef5,5bd713ebea10,5cad1783aa83,5cd28bf27178,5d4a46ff9af6,5d698a70e3be,5dafa87b98ca,5e9ce2141b97,5f9bd264ffcb,5fadfd52bfcd,5fae790704b4,60369c37c993,610b908baf03,616de3f4fd75,61bdf2d5261d,61bf9284b18b,64dff3742531,64f8cfb0e3be,6591dec17d49,65d56c5b3c16,673bec3fee92,685b780146d2,6871ba507d61,68c2a0568671,693706279411,6abb4225aad3,6afc60789d69,6b20118d6100,6b28b28a5dae,6c2138159694,6c2dee4445d4,6c5829cf0a88,6c9ca7bd2732,6cf5f602b8ac,6d6764980aef,6d691118576c,6dbd553c515e,6e211c7fa6c3,6e4218e4f053,6eeef58f3bb0,6f706d42ac0f,6fd6d60dd748,6ff85afaa386,70c303882e3b,70dbefc8b0c5,71fdfa1b640d,722a8d26517d,7349fe6c6b2c,738005f835d0,73a5eeec7b39,749367c7931a,74a2f1657bd6,758c07df4b3e,761c1a8c11b1,76de853e07a1,773bb70ffa52,775d5e2e7a09,778636a719c5,77fc65189fdb,792c091536de,7a8e020a0df5,7aeb9b70e314,7b3c8fa390c9,7b74c4b40771,7bd25a3f787f,7c312c01d54c,7cb2fdfcdda6,7ce956b2fd12,7dbf1968cd3c,7ddfd6798a2d,7e2b19199d57,7e2fb2fced8d,7ed4a4872a0e,7fba58d70ef6,7fd96164e8da,8011ae8882e4,801324a7eecd,80768bde68ef,81119ca23c2a,81d02e651d5a,845054381a4a,8471416d5425,849d01382d22,84d7e23448f4,85808c2fc9db,862125d2d5a8,8639d30dd898,86c9f8b50130,8762bddfc92a,893bb06cf7f0,8a247cf366c0,8ad063d22671,8b4e7ceba4fb,8b9ef66252b7,8bfcb4462e9f,8cbe95502eda,8cc7316de9dc,8cf495f44c00,8d6e38aaf273,8e43ac35b016,8eac9c629046,8eb077d14ec1,8fa3cd9fb399,9018d7a997c3,909bd399123b,90bb15e10c6a,91adee63eeba,934a40aec61b,934ede608958,93b3da585f54,946e8cd1ad11,9560e3b4df67,95dc8361df49,9667c41731b2,970be6ba8553,97f7b8c8d489,98cfc52d61fc,991f347b3818,997e161f5792,99ca106754a8,9a1aaff18b2f,9a9eb1cd4bdf,9ad915af8353,9b45c82fe060,9b854e0d2f0a,9c1f46362f0d,9c30b84c2c42,9c995176fc70,9ccea9957f53,9e670e5e382e,9effdd4e2e8b,9f4d56b94a06,9f8232fdbfe3,9fef766b9d8e,a02b4db281c8,a08e6ff989b5,a0c8b7f7ac59,a10d80e3b4ae,a1836921b594,a1bc7de2b7ee,a1ccdaa372de,a219a012c30f,a239e9686244,a25d56cc1010,a31504057c53,a344e3077e22,a8a352a2bef6,a8c2e0818270,a9f5d718d471,aa2af60c751d,aa7007dc19c5,abecf43b8072,acdbd63a3bb5,ad20e3f02b71,af040f0f3135,af2a9b7e4792,af3fa3b2184b,af97a4bf9472,af9ebdc0d910,b0899948422e,b20a27478b40,b27b876a2065,b38bcf079fdf,b3c35a370b25,b4d759ee4de1,b7c4e4a32b7f,b7f6e3154a93,b7fc82cf10ab,b8088cb4e1ac,b811bdae2fb1,b8d3f4fd047e,b9aa6fb19f16,b9c2129a1cd7,b9c3785ba73e,b9f5ac116d5e,bd287257a6bb,be0555066f49,be100518a058,be4ab6f88548,be591f8b5332,bf10a31b5ecb,bf77996d3e3a,c0fa33e5d7c1,c24cee598934,c28772d4c760,c2adcac01841,c2b62b108f9d,c345d49e56c5,c4abe9137496,c4d2070a97a8,c67b29f1d9e1,c6af1893f795,c7258b851caa,c87a5926242b,c8d8977b13a6,c93c5c905fd8,ca90cff3bce5,cc0483bf0b1d,cc774b3a0cf9,cd153e83f3ec,cdf586770d2d,ce76980dce3f,cf9bfc2a8926,cfd50914335c,d026a2ff8098,d20ef1ac47d4,d21de669e565,d2821ccbae67,d2a76ac30d4c,d2c15f5b299d,d3b045d411a3,d3dde958592f,d40a7b861b81,d479c3367506,d500ac6e7355,d5d3e35d3263,d77eeaf19483,d78b65991561,d7f9fbc0f7ed,d83610e04b70,d87f8fc30780,d8d961ba90b6,d8ebe5a28f87,daa03253465a,dd76b7502807,de35d3c50f96,ded9bab79d40,deef29e368d6,dfbb1c53c1b9,dff37ce75fbf,e006e5e3f298,e018666e0946,e0446599f8a4,e21b46fb31db,e22ebb4eae0a,e2645f7ccc07,e291a72efb2c,e368920800d6,e4814e28764b,e52117103f38,e55506028b2f,e5aba724e909,e8b3964ca21e,e90e8885ad20,e9448f467651,e9cbd2db13fa,ea132a7ab527,ea43900d8634,eac318c8f085,ec00b6a734f0,ec54c7061764,ecc51914bf58,ed7a0f54d709,ee0fb84a5612,f06a4fc314c2,f088e7e0b97d,f090d1760d4b,f1bb571b135c,f28821005e8d,f3921e62ad76,f3c6aaf06099,f43c385bf2c7,f49ece03c81e,f4b7661e50ad,f5a63cfc262f,f679ab6ddc79,f682a6c3b816,f68cb51fdde3,f7f60c32c395,f7fe81b0ae99,f85a39c44d45,f8cdbb7574b8,f920c827a338,f98dd6722b50,fa1a29f776e0,fa86c870999d,fae16624dd2d,fb2d4ecafabc,fb4165aa52cf,fbe08a5aa485,fccf08a75988,fe069b015eb7,fe2f7fddfac5';
const spH_ = iq => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'sp:' + iq, Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('').slice(0, 12);
const notSp_ = iq => ACTIVE_SP.indexOf(spH_(iq)) < 0;
const notSpOld_ = iq => BLOCKED_SP.indexOf(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'sp:' + iq, Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('').slice(0, 12)) >= 0;
const ADV_PAUSED = false;   // ⛔ إيقاف طلبات السلف مؤقتًا (تقفيل الرواتب): true = موقوفة ورسالة تنبيه بتظهر للمناديب، false = شغالة عادي
const ADV_GAP_DAYS = 7;   // بعد الموافقة على سلفة، المندوب يقدر يطلب سلفة جديدة بعد 7 أيام
const ADV_REJ_DAYS = 3;   // بعد رفض سلفة، المندوب يقدر يطلب سلفة جديدة بعد 3 أيام
const ADV_WINS = [[10, 15]];   // طلبات السلف متاحة يوميًا من 10 الصبح لـ 3 العصر بتوقيت السعودية
const ADV_NIGHT = [20, 24], ADV_NIGHT_FROM = '2026-11-21';   // وكمان من 8 بالليل لـ 12 بالليل (للمناديب اللي بيشتغلوا بالليل)
const advOpen_ = () => { const now = new Date(), h = Number(Utilities.formatDate(now, 'Asia/Riyadh', 'H')), d = Utilities.formatDate(now, 'Asia/Riyadh', 'yyyy-MM-dd');
  const wins = d >= ADV_NIGHT_FROM ? ADV_WINS.concat([ADV_NIGHT]) : ADV_WINS; return (d === '2026-12-13' && h >= 10) || wins.some(w => h >= w[0] && h < w[1]); };   // استثناء 13-12: مفتوحة من 10 الصبح لـ 12 بالليل        // أقصى عدد طلبات للمندوب في اليوم

function setup() {
  const ss = ss_();
  let sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#2b2470').setFontColor('#ffffff');
  sh.setFrozenRows(1); sh.setRightToLeft(true);
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build();
  sh.getRange(2, 13, 2000, 1).setDataValidation(rule);
  sh.setColumnWidths(1, HEAD.length, 130); sh.setColumnWidth(12, 320); sh.setColumnWidth(14, 260); sh.hideColumns(16);
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
const clean_ = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, n || 200);

function doGet(e) {
  const p = e.parameter || {};
  if (p.action === 'status') return json_(status_(clean_(p.iq, 10), clean_(p.tok, 40)));
  if (p.action === 'config') return json_({ ok: true, advPaused: ADV_PAUSED });
  if (p.action === 'ann') return json_(annFor_(clean_(p.iq, 10), clean_(p.tok, 40)));
  if (p.action === 'ann_img') return json_(annImg_(clean_(p.iq, 10), clean_(p.tok, 40), clean_(p.id, 20)));
  const admin = p.page === 'admin';
  const t = HtmlService.createTemplateFromFile(admin ? 'admin' : 'driver');   // ملفات driver.html و admin.html من فولدر gas
  t.url = ScriptApp.getService().getUrl();
  return t.evaluate().setTitle(admin ? 'إدارة طلبات المناديب' : 'طلبات المناديب')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  let b; try { b = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, err: 'bad' }); }
  if (b.action === 'status') return json_(status_(clean_(b.iq, 10), clean_(b.tok, 40)));
  if (b.action === 'my_file') return json_(myFile_(clean_(b.iq, 10), clean_(b.tok, 40), String(b.id || '')));
  if (b.action === 'reply') return json_(driverReply_(b));
  if (b.action === 'admin_list' || b.action === 'admin_update' || b.action === 'admin_file' || b.action === 'admin_profiles' || /^ann_(list|save|set|pic)$/.test(String(b.action))) {
    const role = adminOk_(b.pass); if (!role) return json_({ ok: false, err: 'pass' });
    if (b.action === 'admin_update' && role !== 'admin' && role !== 'legal' && role !== 'hr' && role !== 'dept') return json_({ ok: false, err: 'role' });
    const st = role === 'dept' ? STAFF[String(b.pass)] : null, dep = st ? String(st[1]) : role === 'legal' ? 'legal' : '';
    const who = st ? String(st[0]) : role === 'legal' && Object.prototype.hasOwnProperty.call(LEGAL_USERS, String(b.pass)) ? String(LEGAL_USERS[String(b.pass)]) : role === 'hr' ? String(HR_USERS[String(b.pass)]) : '';
    if (/^ann_/.test(String(b.action))) return json_(role === 'admin' || role === 'ads' ? annAdmin_(b) : { ok: false, err: 'role' });   // الإعلانات: الإدارة ومسؤول الدعاية والإعلان
    if (b.action === 'admin_list') { const o = adminList_(role, dep); o.role = role; o.who = who; o.dep = dep; o.depts = DEPTS; if (role === 'admin' || role === 'view' || dep === 'comp' || dep === 'mgr') { o.staff = {}; Object.values(STAFF).forEach(s => { if (s && DEPTS[s[1]]) (o.staff[s[1]] = o.staff[s[1]] || []).push(String(s[0])); }); } return json_(o); }
    if (b.action === 'admin_file') return json_(adminFile_(String(b.id || ''), role, dep));
    if (b.action === 'admin_profiles') return json_(role === 'admin' || role === 'view' ? profiles_() : { ok: false, err: 'role' });
    return json_(adminUpdate_(b, role, who, dep));
  }
  if (b.action !== 'submit') return json_({ ok: false, err: 'bad' });
  const iq = clean_(b.iq, 10);
  if (!/^[12]\d{9}$/.test(iq)) return json_({ ok: false, err: 'iq' });
  if (notSp_(iq)) return json_({ ok: false, err: 'notsp' });
  const type = ['سلفة', 'شكوى', 'آيبان', 'تحديث بيانات', 'طلب حركة'].indexOf(b.type) >= 0 ? b.type : '';
  const MOV = type === 'طلب حركة';
  if (MOV && MOV_KINDS.indexOf(String(b.reason)) < 0) return json_({ ok: false, err: 'movkind' });
  if (MOV && b.reason === 'فتح شريحة بنزين جديدة' && (!Array.isArray(b.files) || b.files.length < 3)) return json_({ ok: false, err: 'movfiles' });
  const UPD = type === 'تحديث بيانات', upd = UPD ? updCheck_(b) : null; if (upd && !upd.ok) return json_({ ok: false, err: upd.err });
  if (!type) return json_({ ok: false, err: 'type' });
  if (type === 'سلفة' && ADV_PAUSED) return json_({ ok: false, err: 'paused' });
  if (type === 'سلفة' && !advOpen_()) return json_({ ok: false, err: 'closed' });
  const amount = type === 'سلفة' ? Math.round(Number(b.amount) || 0) : '';
  if (type === 'سلفة' && !(amount > 0 && amount <= 20000)) return json_({ ok: false, err: 'amount' });
  const details = clean_(b.details, 1500);
  if (type === 'شكوى' && details.length < 5) return json_({ ok: false, err: 'details' });
  const iban = String(b.iban || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if ((type === 'آيبان' || type === 'سلفة' || (UPD && iban)) && !ibanOk_(iban)) return json_({ ok: false, err: 'iban' });
  const att = type === 'آيبان' ? { ok: true, list: [] } : UPD ? { ok: true, list: upd.list } : attCheck_(b.files); if (!att.ok) return json_({ ok: false, err: att.err });

  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = ss_().getSheetByName(SHEET);
    const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues() : [];
    const today = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd');
    const mine = rows.filter(r => String(r[3]) === iq);
    const tok = clean_(b.tok, 40);
    if (!/^[0-9a-f]{32}$/.test(tok)) return json_({ ok: false, err: 'tok' });
    if (mine.some(r => r[15] && String(r[15]) !== tok)) return json_({ ok: false, err: 'tok' });
    if (mine.filter(r => Utilities.formatDate(new Date(r[1]), 'Asia/Riyadh', 'yyyy-MM-dd') === today).length >= MAX_PER_DAY) return json_({ ok: false, err: 'limit' });
    // طلب سلفة واحد بس في اليوم، وشكوتين بحد أقصى في اليوم
    const todayOf = t => mine.filter(r => r[2] === t && r[1] && Utilities.formatDate(new Date(r[1]), 'Asia/Riyadh', 'yyyy-MM-dd') === today).length;
    if (type === 'سلفة' && todayOf('سلفة') >= 1) return json_({ ok: false, err: 'advday' });
    if (type === 'شكوى' && todayOf('شكوى') >= 2) return json_({ ok: false, err: 'cmpday' });
    if (UPD && todayOf('تحديث بيانات') >= 2) return json_({ ok: false, err: 'updday' });
    if (MOV && todayOf('طلب حركة') >= 2) return json_({ ok: false, err: 'movday' });
    if (MOV && mine.some(r => r[2] === 'طلب حركة' && String(r[10]) === String(b.reason) && (r[12] === 'جديد' || r[12] === 'تحت المراجعة'))) return json_({ ok: false, err: 'movopen' });
    if (type === 'سلفة' && mine.some(r => r[2] === 'سلفة' && (r[12] === 'جديد' || r[12] === 'تحت المراجعة'))) return json_({ ok: false, err: 'open' });
    // بعد الموافقة على سلفة: مفيش سلفة جديدة غير بعد أسبوع — وبعد الرفض: بعد 3 أيام (من تاريخ الرد)
    if (type === 'سلفة') {
      let best = null;
      mine.forEach(r => { if (r[2] !== 'سلفة') return; const gap = r[12] === 'تمت الموافقة' ? ADV_GAP_DAYS : r[12] === 'مرفوض' ? ADV_REJ_DAYS : 0; if (!gap) return;
        const t = new Date(r[14] || r[1]).getTime(); if (!(t > 0)) return; const u = t + gap * 864e5;
        if (!best || u > best.u) best = { u, err: r[12] === 'مرفوض' ? 'advrej' : 'advweek' }; });
      if (best && best.u > Date.now()) return json_({ ok: false, err: best.err, until: Utilities.formatDate(new Date(best.u), 'Asia/Riyadh', 'yyyy-MM-dd') });
    }
    const no = (type === 'سلفة' ? 'S' : type === 'آيبان' ? 'B' : UPD ? 'U' : MOV ? 'M' : 'C') + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyMMdd') + '-' + String(rows.length + 1).padStart(4, '0');
    const row = [no, new Date(), type, "'" + iq, clean_(b.name, 120), clean_(b.acc, 200), clean_(b.sup, 80), clean_(b.city, 60), "'" + clean_(b.phone, 15),
      amount, UPD ? upd.reason : clean_(b.reason, 80), UPD ? updDetails_(upd, iban, b) : details, 'جديد', '', '', tok, '', UPD ? (upd.note ? tr_(upd.note) : '-') : tr_(details)];
    sh.appendRow(row);
    let attNote = '', savedIds = [];
    if (att.list.length) {
      try { const dir = attDir_(), saved = att.list.map((f, i) => { const fl = dir.createFile(Utilities.newBlob(f.bytes, f.t, no + '-' + (i + 1) + '-' + f.n.replace(/\.[^.]*$/, '') + '.' + ATT_TYPES[f.t])); savedIds.push(fl.getId()); return f.n + ' | ' + fl.getId(); });
        if (!sh.getRange(1, 20).getValue()) sh.getRange(1, 20).setValue('المرفقات');
        sh.getRange(sh.getLastRow(), 20).setValue(saved.join('\n')); attNote = `\nالمرفقات: ${saved.length} ملف`; }
      catch (x) { attNote = '\nالمرفقات: تعذّر الحفظ'; }
    }
    if (iban) saveIban_(iq, row[4], iban, clean_(type === 'سلفة' || UPD ? b.bank : b.reason, 60), clean_(b.holder, 80), row[8].slice(1), no);
    if (UPD) saveProfile_(iq, row[4], tok, upd, savedIds, iban, clean_(b.bank, 60), row[8].slice(1), no);
    if (MOV) deptMail_('move', `طلب حركة جديد — ${row[10]} — ${row[4]} (${no})`, `وصل طلب جديد لقسم الحركة: ${row[10]}\n\nرقم الطلب: ${no}\nالاسم: ${row[4]}\nالإقامة: ${iq}\nالحساب: ${row[5]}\nالمشرف: ${row[6]}\nالجوال: ${row[8].slice(1)}\n\n${details}` + attNote, true);
    if (type === 'شكوى') { const dp = DEPT_OF[String(row[10])] || 'comp'; deptMail_('comp', `شكوى جديدة — ${row[4]} (${no})`, `وصلت شكوى جديدة إلى قسم الشكاوى.` + (dp !== 'comp' ? `\nالقسم المقترح: ${DEPTS[dp]}` : '') + `\n\nرقم الطلب: ${no}\nالاسم: ${row[4]}\nالإقامة: ${iq}\nالحساب: ${row[5]}\nالمشرف: ${row[6]}\nنوع الشكوى: ${row[10]}\nالتفاصيل: ${details}` + (row[17] && row[17] !== '-' ? `\nالترجمة: ${row[17]}` : '') + attNote); }
    if (NOTIFY) {
      try {
        MailApp.sendEmail(Session.getEffectiveUser().getEmail(), `${MOV ? 'طلب حركة' : 'طلب ' + type} جديد — ${row[4]} (${no})`,
          `النوع: ${type}\nالاسم: ${row[4]}\nالإقامة: ${iq}\nالحساب: ${row[5]}\nالمشرف: ${row[6]}\nالجوال: ${row[8].slice(1)}\n` +
          (type === 'سلفة' ? `المبلغ: ${amount} ريال\n` : '') + `السبب / النوع: ${row[10]}\nالتفاصيل: ${details}\n` + (row[17] ? `الترجمة: ${row[17]}\n` : '') + attNote + `\nافتح الشيت: ${ss_().getUrl()}`);
      } catch (x) {}
    }
    return json_({ ok: true, no });
  } finally { lock.releaseLock(); }
}

// اسم القسم اللي بيظهر للمندوب على الرد
const byLbl_ = (type, who) => { who = String(who || ''); if (!who) return '';
  if (type === 'شكوى') return Object.values(DEPTS).find(d => who.indexOf(d) === 0) || ((who.match(/^(الشؤون القانونية|الموارد البشرية)/) || [])[1]) || 'قسم الشكاوى';
  if (type === 'طلب حركة') return 'قسم الحركة';
  return (who.match(/^(الشؤون القانونية|الموارد البشرية)/) || [])[1] || who; };
// المحادثة كاملة للمندوب: كل ردود الأقسام (من «سجل الردود») + ردود المندوب، بالترتيب — من غير الملاحظات الداخلية (الإحالة / السماح بالرد)
function thread_(r) {
  const out = [], parts = String(r[18] || '').split(/\n(?=\d{4}-\d{2}-\d{2} \d{2}:\d{2} — )/);
  let lastA = '';
  // الشكوى نفسها أول رسالة في المحادثة
  if (r[2] === 'شكوى' && String(r[11] || '').trim()) out.push({ at: r[1] ? Utilities.formatDate(new Date(r[1]), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') : '', k: 'q', t: String(r[11]).trim() });
  parts.forEach(p => { const m = p.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) — ([\s\S]*)$/); if (!m || /^المندوب: /.test(m[2])) return;
    const rf = m[2].match(/\[أُحيلت من [^\]]*? إلى ([^\]]+)\]/);   // تحويل الشكوى لقسم تاني (من غير اسم الموظف)
    (() => { let k = -1, st = '';   // «الاسم» ممكن يكون فيه « — » (القسم — الموظف) فبندوّر على « — الحالة»
      STATUSES.forEach(s => { const j = m[2].indexOf(' — ' + s); if (j >= 0 && (k < 0 || j < k)) { k = j; st = s; } }); if (k < 0) return;
      const who = m[2].slice(0, k); let tail = m[2].slice(k + 3 + st.length); if (tail.indexOf(': ') !== 0) return;
      const t = tail.slice(2).replace(/(\s*\[(تم السماح للمندوب بالرد|تم إيقاف رد المندوب|أُحيلت من [^\]]*)\])+\s*$/, '').replace(/ \(\+ \d+ مرفق\)\s*$/, '').trim();
      if (!t || t === lastA) return; lastA = t; out.push({ at: m[1], k: 'a', by: byLbl_(r[2], who), t }); })();
    if (rf) out.push({ at: m[1], k: 'f', to: rf[1].trim() }); });
  const cur = String(r[13] || '').trim();
  if (cur && cur !== lastA) out.push({ at: r[14] ? Utilities.formatDate(new Date(r[14]), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') : '', k: 'a', by: byLbl_(r[2], r[16]), t: cur });
  drLines_(r[22]).forEach(d => out.push({ at: d.at, k: 'd', t: d.t }));
  const key = x => x[0].at || '9999';
  return out.map((x, i) => [x, i]).sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a[1] - b[1]).map(x => x[0]);
}
function status_(iq, tok) {
  if (notSp_(iq)) return { ok: false, err: 'notsp' };
  if (!/^[12]\d{9}$/.test(iq) || !/^[0-9a-f]{32}$/.test(tok || '')) return { ok: false, err: 'iq' };
  const sh = reqSh_();
  if (sh.getLastRow() < 2) return { ok: true, list: [] };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues();
  const list = rows.filter(r => String(r[3]) === iq && String(r[15]) === tok).map(r => ({
    no: r[0], date: Utilities.formatDate(new Date(r[1]), 'Asia/Riyadh', 'yyyy-MM-dd'), type: r[2], amount: r[9], reason: r[10], status: r[12] || 'جديد', reply: r[13] || '', by: byLbl_(r[2], r[16]), th: thread_(r), att: attOf_(r[19]).length, ratt: attOf_(r[20]),
    allow: String(r[21]) === 'نعم', rAt: r[14] ? Utilities.formatDate(new Date(r[14]), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') : '', dr: drLines_(r[22]), datt: attOf_(r[23])
  })).reverse().slice(0, 20);
  return { ok: true, list, prof: prof_(iq, tok) };
}

/* ===== صفحة الإدارة ===== */
// كلمة سر مسؤول الدعاية والإعلان: من إعدادات المشروع ← خصائص النص البرمجي (Script properties) باسم ADS_PASS — 8 حروف أو أكتر
const adsPass_ = () => String(PropertiesService.getScriptProperties().getProperty('ADS_PASS') || '');
function adminOk_(pass) {
  const c = CacheService.getScriptCache(), k = 'fails';
  const fails = Number(c.get(k) || 0);
  if (fails >= 10) return false;                       // بعد 10 محاولات غلط يقفل 10 دقايق
  if (ADMIN_PASS.length >= 8 && ADMIN_PASS !== 'غيّر-الكلمة-دي' && String(pass) === ADMIN_PASS) return 'admin';
  if (VIEW_PASS.length >= 8 && String(pass) === VIEW_PASS) return 'view';
  if (LEGAL_PASS.length >= 8 && String(pass) === LEGAL_PASS) return 'legal';
  if (String(pass).length >= 8 && Object.prototype.hasOwnProperty.call(LEGAL_USERS, String(pass))) return 'legal';
  if (String(pass).length >= 8 && Object.prototype.hasOwnProperty.call(HR_USERS, String(pass))) return 'hr';
  if (String(pass).length >= 8 && Object.prototype.hasOwnProperty.call(STAFF, String(pass)) && DEPTS[STAFF[String(pass)][1]]) return 'dept';
  if (SUP_PASS.length >= 8 && String(pass) === SUP_PASS) return 'sup';
  { const ap = adsPass_(); if (ap.length >= 8 && String(pass) === ap) return 'ads'; }   // مسؤول الدعاية والإعلان: الإعلانات بس
  c.put(k, String(fails + 1), 600); return false;
}
// ردود المندوب: كل سطر «yyyy-MM-dd HH:mm — النص» (والترجمة بعد 🌐 للإدارة بس)
const drLines_ = v => String(v || '').split('\n').filter(Boolean).map(l => { const m = l.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) — ([\s\S]*)$/); return m ? { at: m[1], t: m[2].split(' 🌐 ')[0] } : { at: '', t: l }; });
function adminList_(role, dep) {
  const sh = reqSh_();
  if (sh.getLastRow() < 2) return { ok: true, list: [] };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues();
  const f = d => d ? Utilities.formatDate(new Date(d), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') : '';
  if (!sh.getRange(1, 18).getValue()) sh.getRange(1, 18).setValue('الترجمة للعربي');
  let n = 0;   // ترجمة الطلبات القديمة اللي لسه ماتترجمتش (20 في كل مرة)
  rows.forEach((r, i) => { if (n < 20 && r[0] && r[11] && r[17] === '') { const t = tr_(r[11]); r[17] = t || '-'; sh.getRange(i + 2, 18).setValue(r[17]); n++; } });
  return { ok: true, list: rows.filter(r => r[0] && canSee_(role, dep, r)).map(r => ({ dept: r[2] === 'شكوى' ? deptOf_(r) : '', sug: r[2] === 'شكوى' ? DEPT_OF[String(r[10])] || '' : '',
    // الإحالة: إمتى اتحالت، وهل القسم المحال له رد بعدها
    ...(() => { if (r[2] !== 'شكوى' || deptOf_(r) === 'comp') return {}; const d = deptOf_(r), L = String(r[18] || '').split('\n').filter(l => l.indexOf('إلى ' + DEPTS[d] + ']') >= 0); const refAt = L.length ? L[L.length - 1].slice(0, 16) : ''; return { refAt, refDone: String(r[16] || '').indexOf(DEPTS[d]) === 0 }; })(), no: r[0], date: f(r[1]), type: r[2], iq: String(r[3]), name: r[4], acc: r[5], sup: r[6], city: r[7], phone: String(r[8]),
    amount: r[9], reason: r[10], details: r[11], status: r[12] || 'جديد', reply: r[13] || '', replied: f(r[14]), by: r[16] || '', tr: r[17] && r[17] !== '-' ? r[17] : '', log: r[18] || '', att: attOf_(r[19]), ratt: attOf_(r[20]),
    allow: String(r[21]) === 'نعم', dr: String(r[22] || ''), datt: attOf_(r[23]), dNew: (() => { const L = drLines_(r[22]); if (!L.length) return false; const last = L[L.length - 1].at; return !r[14] || last >= f(r[14]); })() })).reverse() };
}
const attOf_ = v => String(v || '').split('\n').map(l => { const i = l.lastIndexOf(' | '); return i < 0 ? null : { n: l.slice(0, i), id: l.slice(i + 3).trim() }; }).filter(Boolean);
// فتح مرفق: بيتأكد إن الملف تبع طلب اللي فاتح ليه صلاحية يشوفه (الشؤون القانونية = الشكاوى، المشرفين = السلف)
function adminFile_(id, role, dep) {
  if (!/^[\w-]{10,}$/.test(id)) return { ok: false, err: 'no' };
  const sh = ss_().getSheetByName(SHEET); if (sh.getLastRow() < 2) return { ok: false, err: 'no' };
  const rows = reqSh_().getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues(), all = x => attOf_(x[19]).concat(attOf_(x[20]), attOf_(x[23]));
  const r = rows.find(x => all(x).some(a => a.id === id)); if (!r) return { ok: false, err: 'no' };
  if (!canSee_(role, dep, r)) return { ok: false, err: 'role' };
  const bl = DriveApp.getFileById(id).getBlob();
  return { ok: true, t: bl.getContentType(), n: all(r).find(a => a.id === id).n, d: Utilities.base64Encode(bl.getBytes()) };
}
// المندوب بيفتح ملف من مرفقات طلبه (أو مرفقات رد الإدارة عليه) — بعد التأكد من الإقامة ورمز التحقق
function myFile_(iq, tok, id) {
  if (notSp_(iq) || !/^[12]\d{9}$/.test(iq) || !/^[0-9a-f]{32}$/.test(tok || '') || !/^[\w-]{10,}$/.test(id)) return { ok: false, err: 'no' };
  const sh = ss_().getSheetByName(SHEET); if (sh.getLastRow() < 2) return { ok: false, err: 'no' };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 24).getValues(), all = x => attOf_(x[19]).concat(attOf_(x[20]), attOf_(x[23]));
  const r = rows.find(x => String(x[3]) === iq && String(x[15]) === tok && all(x).some(a => a.id === id)); if (!r) return { ok: false, err: 'no' };
  const bl = DriveApp.getFileById(id).getBlob();
  return { ok: true, t: bl.getContentType(), n: all(r).find(a => a.id === id).n, d: Utilities.base64Encode(bl.getBytes()) };
}
// رد المندوب على طلب (بس لو الإدارة فعّلت «السماح للمندوب بالرد» على الطلب ده) — نص لحد 1000 حرف و3 مرفقات، و5 ردود بحد أقصى في اليوم
function driverReply_(b) {
  const iq = clean_(b.iq, 10), tok = clean_(b.tok, 40), no = clean_(b.no, 20);
  if (notSp_(iq) || !/^[12]\d{9}$/.test(iq) || !/^[0-9a-f]{32}$/.test(tok)) return { ok: false, err: 'iq' };
  const txt = clean_(b.text, 1000), att = attCheck_(b.files); if (!att.ok) return att;
  if (txt.length < 2 && !att.list.length) return { ok: false, err: 'rempty' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = reqSh_(); if (sh.getLastRow() < 2) return { ok: false, err: 'no' };
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues();
    const i = rows.findIndex(r => String(r[0]) === no && String(r[3]) === iq && String(r[15]) === tok); if (i < 0) return { ok: false, err: 'no' };
    const r = rows[i]; if (String(r[21]) !== 'نعم') return { ok: false, err: 'rclosed' };
    const now = new Date(), stamp = Utilities.formatDate(now, 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'), prev = String(r[22] || '');
    if (prev.split('\n').filter(l => l.startsWith(stamp.slice(0, 10))).length >= 5) return { ok: false, err: 'rlimit' };
    let attNote = '';
    if (att.list.length) { const dir = attDir_(), old = String(r[23] || ''), n0 = old ? old.split('\n').length : 0;
      const saved = att.list.map((f, k) => { const fl = dir.createFile(Utilities.newBlob(f.bytes, f.t, no + '-D' + (n0 + k + 1) + '-' + f.n.replace(/\.[^.]*$/, '') + '.' + ATT_TYPES[f.t])); return f.n + ' | ' + fl.getId(); });
      sh.getRange(i + 2, 24).setValue((old ? old + '\n' : '') + saved.join('\n')); attNote = ' (+ ' + saved.length + ' مرفق)'; }
    const one = txt.replace(/\s*\n\s*/g, ' '), t = one ? tr_(one) : '';
    sh.getRange(i + 2, 23).setValue((prev ? prev + '\n' : '') + stamp + ' — ' + (one || '(مرفقات فقط)') + attNote + (t && t !== '-' && t !== one ? ' 🌐 ' + t : ''));
    const log = String(r[18] || ''); sh.getRange(i + 2, 19).setValue((log ? log + '\n' : '') + stamp + ' — المندوب: ' + (one || '(مرفقات فقط)') + attNote);
    if (NOTIFY) { try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), `رد من المندوب — ${r[4]} (${no})`, `الطلب: ${no} (${r[2]})\nالاسم: ${r[4]}\nالإقامة: ${iq}\n\nالرد: ${one || '(مرفقات فقط)'}${attNote}${t && t !== '-' && t !== one ? '\nالترجمة: ' + t : ''}\n\nافتح الشيت: ${ss_().getUrl()}`); } catch (x) {} }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function adminUpdate_(b, role, who, dep) {
  if (STATUSES.indexOf(b.status) < 0) return { ok: false, err: 'status' };
  const att = attCheck_(b.files); if (!att.ok) return { ok: false, err: att.err };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = ss_().getSheetByName(SHEET);
    const nos = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues().map(r => String(r[0]));
    const i = nos.indexOf(String(b.no)); if (i < 0) return { ok: false, err: 'no' };
    const m0 = sh.getMaxColumns(); if (m0 < HEAD.length) sh.insertColumnsAfter(m0, HEAD.length - m0);
    const R0 = sh.getRange(i + 2, 1, 1, HEAD.length).getValues()[0]; if (!canSee_(role, dep, R0)) return { ok: false, err: 'role' };
    // إحالة الشكوى لقسم تاني: الإدارة وقسم الشكاوى بس
    let refLine = '';
    if (b.dept && R0[2] === 'شكوى' && DEPTS[b.dept] && (role === 'admin' || dep === 'comp') && b.dept !== deptOf_(R0)) { if (!sh.getRange(1, 25).getValue()) sh.getRange(1, 25).setValue('القسم المختص'); sh.getRange(i + 2, 25).setValue(b.dept); refLine = ' [أُحيلت من ' + DEPTS[deptOf_(R0)] + ' إلى ' + DEPTS[b.dept] + ']';
      deptMail_(b.dept, `شكوى محالة إلى ${DEPTS[b.dept]} — ${R0[4]} (${R0[0]})`, `تمت إحالة شكوى إلى ${DEPTS[b.dept]}.\n\nرقم الطلب: ${R0[0]}\nالاسم: ${R0[4]}\nالإقامة: ${R0[3]}\nنوع الشكوى: ${R0[10]}\nالتفاصيل: ${R0[11]}` + (b.reply ? `\nملاحظة الإحالة: ${clean_(b.reply, 800)}` : '')); }
    if (att.list.length && String(sh.getRange(i + 2, 3).getValue()) !== 'شكوى') return { ok: false, err: 'attcmp' };
    // مرفقات الرد (صورة / PDF) بتتحفظ في فولدر المرفقات وبتظهر للمندوب تحت الرد
    let attLine = '';
    if (att.list.length) { const dir = attDir_(), no = String(b.no), old = String(sh.getRange(i + 2, 21).getValue() || ''), n0 = old ? old.split('\n').length : 0;
      const saved = att.list.map((f, k) => { const fl = dir.createFile(Utilities.newBlob(f.bytes, f.t, no + '-R' + (n0 + k + 1) + '-' + f.n.replace(/\.[^.]*$/, '') + '.' + ATT_TYPES[f.t])); return f.n + ' | ' + fl.getId(); });
      if (!sh.getRange(1, 21).getValue()) sh.getRange(1, 21).setValue('مرفقات الرد');
      sh.getRange(i + 2, 21).setValue((old ? old + '\n' : '') + saved.join('\n')); attLine = ' (+ ' + saved.length + ' مرفق)'; }
    sh.getRange(i + 2, 13, 1, 3).setValues([[b.status, clean_(b.reply, 800), new Date()]]);
    let allowLine = '';
    if (typeof b.allowReply === 'boolean') { const m = sh.getMaxColumns(); if (m < HEAD.length) sh.insertColumnsAfter(m, HEAD.length - m); if (!sh.getRange(1, 22).getValue()) sh.getRange(1, 22, 1, 3).setValues([['السماح برد المندوب', 'ردود المندوب', 'مرفقات المندوب']]);
      const was = String(sh.getRange(i + 2, 22).getValue()) === 'نعم'; if (was !== b.allowReply) { sh.getRange(i + 2, 22).setValue(b.allowReply ? 'نعم' : ''); allowLine = b.allowReply ? ' [تم السماح للمندوب بالرد]' : ' [تم إيقاف رد المندوب]'; } }
    if (!sh.getRange(1, 17).getValue()) sh.getRange(1, 17).setValue('رد بواسطة');
    const by = role === 'dept' ? DEPTS[dep] + (who ? ' — ' + who : '') : role === 'legal' ? 'الشؤون القانونية' + (who ? ' — ' + who : '') : role === 'hr' ? 'الموارد البشرية' + (who ? ' — ' + who : '') : 'الإدارة';
    sh.getRange(i + 2, 17).setValue(by);
    // سجل كل الردود (مين رد وقال إيه وإمتى) — للإدارة بس، والمندوب مش بيشوفه
    if (!sh.getRange(1, 19).getValue()) sh.getRange(1, 19).setValue('سجل الردود');
    const old = String(sh.getRange(i + 2, 19).getValue() || ''), line = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') + ' — ' + by + ' — ' + b.status + (b.reply ? ': ' + clean_(b.reply, 800) : '') + attLine + allowLine + refLine;
    sh.getRange(i + 2, 19).setValue((old ? old + '\n' : '') + line);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

/* ===== تحديث بيانات المندوب: صورة الإقامة والرخصة والصورة الشخصية والآيبان والجوال =====
 * كل تحديث بيتسجل كطلب في «الطلبات» (رقمه بيبدأ بـ U) علشان الإدارة تراجعه وترد،
 * وآخر بيانات لكل مندوب بتتحفظ في شيت «بيانات المناديب» (صف واحد لكل إقامة) — والمندوب يقدر يحدّثها في أي وقت */
const PROF_SHEET = 'بيانات المناديب';
const PROF_HEAD = ['رقم الإقامة', 'الاسم', 'الجوال', 'الآيبان', 'البنك', 'صورة الإقامة', 'تاريخ انتهاء الإقامة', 'تحديث الإقامة', 'صورة الرخصة', 'تاريخ انتهاء الرخصة', 'تحديث الرخصة', 'الصورة الشخصية', 'تحديث الصورة', 'آخر تحديث', 'رقم آخر طلب', 'رمز التحقق', 'صورة الجواز', 'تحديث الجواز', 'جوال إضافي (للإجازة)', 'رخصة دراجة نارية', 'تحديث رخصة الدراجة', 'رخصة نقل عام', 'تحديث رخصة النقل العام', 'رخصة نقل خفيف', 'تحديث رخصة النقل الخفيف', 'ملاحظة المندوب'];
const DOC_KINDS = [['iqama', 'صورة الإقامة'], ['license', 'صورة الرخصة'], ['moto', 'رخصة دراجة نارية'], ['pub', 'رخصة نقل عام'], ['light', 'رخصة نقل خفيف'], ['selfie', 'الصورة الشخصية'], ['passport', 'صورة الجواز']];
const XLIC = { moto: [19, 'رخصة دراجة نارية'], pub: [21, 'رخصة نقل عام'], light: [23, 'رخصة نقل خفيف'] };
const dateOk_ = s => /^(20[2-4]\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(s || ''));
const phoneOk_ = s => /^05\d{8}$/.test(s) || /^\d{9,15}$/.test(s) && !/^0/.test(s);
function updCheck_(b) {
  const d = b.docs && typeof b.docs === 'object' ? b.docs : {}, list = [], kinds = [];
  for (const [k, lbl] of DOC_KINDS) { if (!d[k]) continue;
    const c = attCheck_([{ n: lbl, t: d[k].t, d: d[k].d }]); if (!c.ok) return c;
    if (c.list[0].t === 'application/pdf' && k !== 'passport') return { ok: false, err: k === 'selfie' ? 'selfiepdf' : 'absher' };
    c.list[0].n = lbl; list.push(c.list[0]); kinds.push(k); }
  const iqExp = String(b.iqExp || ''), licExp = String(b.licExp || '');
  if (iqExp && !dateOk_(iqExp)) return { ok: false, err: 'iqexp' };
  if (licExp && !dateOk_(licExp)) return { ok: false, err: 'licexp' };
  const phone = String(b.phone || '').replace(/\D/g, '');
  if (phone && !/^05\d{8}$/.test(phone)) return { ok: false, err: 'phone' };
  const phone2 = String(b.phone2 || '').replace(/\D/g, ''), ph2Changed = !!b.phone2Changed;
  if (phone2 && !phoneOk_(phone2)) return { ok: false, err: 'uphone2' };
  const what = kinds.map(k => ({ iqama: 'الإقامة', license: 'الرخصة', selfie: 'الصورة الشخصية', passport: 'الجواز' }[k] || XLIC[k][1]));
  const note = clean_(b.note, 500);
  if (b.iban) what.push('الآيبان'); if (phone && b.phoneChanged) what.push('رقم الجوال'); if (ph2Changed) what.push('الجوال الإضافي'); if (note) what.push('ملاحظة');
  if (!what.length) return { ok: false, err: 'updnone' };
  return { ok: true, list, kinds, iqExp, licExp, phone, phone2, ph2Changed, note, reason: what.join('، ') };
}
function updDetails_(u, iban, b) {
  const L = [];
  if (u.kinds.indexOf('iqama') >= 0) L.push('صورة الإقامة الرقمية (أبشر)' + (u.iqExp ? ' — تنتهي في ' + u.iqExp : ''));
  if (u.kinds.indexOf('license') >= 0) L.push('صورة الرخصة الرقمية (أبشر)' + (u.licExp ? ' — تنتهي في ' + u.licExp : ''));
  Object.keys(XLIC).forEach(k => { if (u.kinds.indexOf(k) >= 0) L.push('صورة ' + XLIC[k][1] + ' (أبشر)'); });
  if (u.kinds.indexOf('selfie') >= 0) L.push('صورة شخصية جديدة');
  if (u.kinds.indexOf('passport') >= 0) L.push('صورة جواز السفر');
  if (iban) L.push('الآيبان: ' + iban.replace(/(.{4})/g, '$1 ').trim() + ' (' + clean_(b.bank, 60) + ') — باسم المندوب');
  if (u.phone && b.phoneChanged) L.push('رقم الجوال للتواصل: ' + u.phone);
  if (u.ph2Changed) L.push('الجوال الإضافي (للإجازة): ' + (u.phone2 || 'حُذف'));
  if (u.note) L.push('ملاحظة المندوب: ' + u.note);
  return L.join('\n');
}
function profSheet_() {
  const ss = ss_(); let sh = ss.getSheetByName(PROF_SHEET);
  if (!sh) { sh = ss.insertSheet(PROF_SHEET); sh.getRange(1, 1, 1, PROF_HEAD.length).setValues([PROF_HEAD]).setFontWeight('bold').setBackground('#2b2470').setFontColor('#ffffff'); sh.setFrozenRows(1); sh.setRightToLeft(true); sh.hideColumns(16); }
  if (!sh.getRange(1, PROF_HEAD.length).getValue()) sh.getRange(1, 1, 1, PROF_HEAD.length).setValues([PROF_HEAD]).setFontWeight('bold').setBackground('#2b2470').setFontColor('#ffffff');
  return sh;
}
function saveProfile_(iq, name, tok, u, ids, iban, bank, phone, no) {
  const sh = profSheet_(), n = sh.getLastRow(), now = new Date();
  const iqs = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0])) : [];
  let i = iqs.indexOf(iq), row = i >= 0 ? sh.getRange(i + 2, 1, 1, PROF_HEAD.length).getValues()[0] : PROF_HEAD.map(() => '');
  row[0] = "'" + iq; row[1] = name;
  if (phone && /^\d{9,15}$/.test(phone)) row[2] = "'" + phone;
  if (iban) { row[3] = "'" + iban; row[4] = bank; }
  u.kinds.forEach((k, j) => { const id = ids[j]; if (!id) return;
    if (k === 'iqama') { row[5] = 'صورة الإقامة | ' + id; row[6] = u.iqExp ? "'" + u.iqExp : ''; row[7] = now; }
    if (k === 'license') { row[8] = 'صورة الرخصة | ' + id; row[9] = u.licExp ? "'" + u.licExp : ''; row[10] = now; }
    if (k === 'selfie') { row[11] = 'الصورة الشخصية | ' + id; row[12] = now; }
    if (k === 'passport') { row[16] = 'صورة الجواز | ' + id; row[17] = now; }
    if (XLIC[k]) { row[XLIC[k][0]] = XLIC[k][1] + ' | ' + id; row[XLIC[k][0] + 1] = now; } });
  if (u.ph2Changed) row[18] = u.phone2 ? "'" + u.phone2 : '';
  if (u.note) row[25] = u.note;
  row[13] = now; row[14] = no; row[15] = tok;
  if (i >= 0) sh.getRange(i + 2, 1, 1, PROF_HEAD.length).setValues([row]); else sh.appendRow(row);
}
const ymd_ = v => v ? (v instanceof Date ? Utilities.formatDate(v, 'Asia/Riyadh', 'yyyy-MM-dd') : String(v).slice(0, 10)) : '';
const idOf_ = v => { const a = attOf_(v); return a.length ? a[0].id : ''; };
// بيانات المندوب الحالية (للمندوب نفسه بس — بعد التأكد من رمز التحقق)
function prof_(iq, tok) {
  const sh = ss_().getSheetByName(PROF_SHEET); if (!sh || sh.getLastRow() < 2) return null;
  const r = sh.getRange(2, 1, sh.getLastRow() - 1, PROF_HEAD.length).getValues().find(x => String(x[0]) === iq); if (!r || String(r[15]) !== tok) return null;
  const ib = String(r[3] || '');
  return { ph: String(r[2] || ''), ph2: String(r[18] || ''), ib4: ib ? ib.slice(-4) : '', iq: r[5] ? { id: idOf_(r[5]), exp: ymd_(r[6]), at: ymd_(r[7]) } : null,
    lic: r[8] ? { id: idOf_(r[8]), exp: ymd_(r[9]), at: ymd_(r[10]) } : null, self: r[11] ? { id: idOf_(r[11]), at: ymd_(r[12]) } : null, pass: r[16] ? { id: idOf_(r[16]), at: ymd_(r[17]) } : null, at: ymd_(r[13]),
    moto: r[19] ? { id: idOf_(r[19]), at: ymd_(r[20]) } : null, pub: r[21] ? { id: idOf_(r[21]), at: ymd_(r[22]) } : null, light: r[23] ? { id: idOf_(r[23]), at: ymd_(r[24]) } : null };
}
// كل بيانات المناديب للإدارة (إكسل) — من غير الصور نفسها
function profiles_() {
  const sh = ss_().getSheetByName(PROF_SHEET); if (!sh || sh.getLastRow() < 2) return { ok: true, list: [] };
  return { ok: true, list: sh.getRange(2, 1, sh.getLastRow() - 1, PROF_HEAD.length).getValues().filter(r => r[0]).map(r => ({ iq: String(r[0]), name: r[1], ph: String(r[2] || ''), ph2: String(r[18] || ''), iban: String(r[3] || ''), bank: r[4],
    iqImg: !!r[5], iqExp: ymd_(r[6]), iqAt: ymd_(r[7]), licImg: !!r[8], licExp: ymd_(r[9]), licAt: ymd_(r[10]), selfie: !!r[11], selfAt: ymd_(r[12]), passImg: !!r[16], passAt: ymd_(r[17]), at: ymd_(r[13]), no: r[14], moto: !!r[19], motoAt: ymd_(r[20]), pub: !!r[21], pubAt: ymd_(r[22]), light: !!r[23], lightAt: ymd_(r[24]), note: String(r[25] || '') })) };
}

/* ===== الإعلانات: الإدارة بس (كلمة سر الإدارة) بتنزّل إعلان (عنوان ونص و/أو صورة)، وبيظهر للمناديب فوق في الصفحة الرئيسية =====
 * كل إعلان صف في شيت «الإعلانات»، والصورة في فولدر المرفقات. الإعلان بيظهر لحد ما يتوقف أو يتمسح (أو لحد تاريخ «إلى» لو اتحدد) */
const ANN_SHEET = 'الإعلانات', ANN_HEAD = ['رقم الإعلان', 'تاريخ الإضافة', 'العنوان', 'النص', 'الصورة', 'يظهر لـ', 'من', 'إلى', 'الحالة'];
const ANN_AUD = { all: 'كل المناديب', k: 'كيتا', h: 'هنقرستيشن' };
function annSh_() { const ss = ss_(); let sh = ss.getSheetByName(ANN_SHEET);
  if (!sh) { sh = ss.insertSheet(ANN_SHEET); sh.getRange(1, 1, 1, ANN_HEAD.length).setValues([ANN_HEAD]).setFontWeight('bold').setBackground('#2b2470').setFontColor('#ffffff'); sh.setFrozenRows(1); sh.setRightToLeft(true); sh.setColumnWidth(4, 320); }
  return sh; }
const annRows_ = () => { const sh = annSh_(); return sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ANN_HEAD.length).getValues() : []; };
const annAud_ = v => Object.keys(ANN_AUD).find(k => ANN_AUD[k] === String(v)) || 'all';
const annLive_ = r => { const d = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd'), f = ymd_(r[6]), t = ymd_(r[7]); return !!r[0] && String(r[8]) === 'ظاهر' && (!f || f <= d) && (!t || t >= d); };
const annVid_ = v => /^فيديو/.test(String(v || '')) && !!idOf_(v);   // الإعلان فيديو قصير مش صورة
const ANN_VT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }, ANN_VBYTES = 20 * 1024 * 1024;
const annOk_ = (iq, tok) => !notSp_(iq) && /^[12]\d{9}$/.test(iq) && /^[0-9a-f]{32}$/.test(tok || '');
// الإعلانات الظاهرة دلوقتي للمندوب (الأحدث فوق) — التصفية حسب المنصة بتحصل في صفحة المندوب
function annFor_(iq, tok) {
  if (!annOk_(iq, tok)) return { ok: false, err: 'iq' };
  return { ok: true, list: annRows_().filter(annLive_).map(r => ({ id: String(r[0]), at: ymd_(r[1]), title: String(r[2] || ''), text: String(r[3] || ''), img: !!idOf_(r[4]) && !annVid_(r[4]), vid: annVid_(r[4]), aud: annAud_(r[5]) })).reverse() };
}
function annImg_(iq, tok, id) {
  if (!annOk_(iq, tok)) return { ok: false, err: 'iq' };
  const r = annRows_().find(x => String(x[0]) === id && annLive_(x)), fid = r && idOf_(r[4]); if (!fid) return { ok: false, err: 'no' };
  const c = CacheService.getScriptCache(), k = 'annimg:' + fid, hit = c.get(k); if (hit) return JSON.parse(hit);
  const bl = DriveApp.getFileById(fid).getBlob(), o = { ok: true, t: bl.getContentType(), d: Utilities.base64Encode(bl.getBytes()) };
  try { const s = JSON.stringify(o); if (s.length < 95000) c.put(k, s, 21600); } catch (x) {}
  return o;
}
function annAdmin_(b) {
  if (b.action === 'ann_list') return { ok: true, list: annRows_().filter(r => r[0]).map(r => ({ id: String(r[0]), at: r[1] ? Utilities.formatDate(new Date(r[1]), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') : '', title: String(r[2] || ''), text: String(r[3] || ''),
    img: !!idOf_(r[4]) && !annVid_(r[4]), vid: annVid_(r[4]), aud: annAud_(r[5]), from: ymd_(r[6]), to: ymd_(r[7]), st: String(r[8] || ''), live: annLive_(r) })).reverse() };
  const id = clean_(b.id, 20);
  if (b.action === 'ann_pic') { const r = annRows_().find(x => String(x[0]) === id), fid = r && idOf_(r[4]); if (!fid) return { ok: false, err: 'no' };
    const bl = DriveApp.getFileById(fid).getBlob(); return { ok: true, t: bl.getContentType(), d: Utilities.base64Encode(bl.getBytes()) }; }
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = annSh_();
    if (b.action === 'ann_save') {
      const title = clean_(b.title, 120), text = clean_(b.text, 1500), aud = ANN_AUD[b.aud] ? String(b.aud) : 'all';
      const from = dateOk_(b.from) ? String(b.from) : '', to = dateOk_(b.to) ? String(b.to) : '';
      if (from && to && to < from) return { ok: false, err: 'anndates' };
      let img = null; if (b.img) { const c = attCheck_([{ n: 'إعلان', t: b.img.t, d: b.img.d }]); if (!c.ok) return c; if (c.list[0].t === 'application/pdf') return { ok: false, err: 'atttype' }; img = c.list[0]; }
      let vid = null; if (b.vid) { const t = String(b.vid.t || ''); if (!ANN_VT[t]) return { ok: false, err: 'vidtype' }; let by; try { by = Utilities.base64Decode(String(b.vid.d || '')); } catch (x) { return { ok: false, err: 'vidtype' }; }
        if (!by.length || by.length > ANN_VBYTES) return { ok: false, err: 'vidsize' }; vid = { t, bytes: by }; }
      if (!title && !text && !img && !vid) return { ok: false, err: 'annempty' };
      const nid = 'A' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyMMdd-HHmmss');
      let cell = ''; if (img) { const fl = attDir_().createFile(Utilities.newBlob(img.bytes, img.t, 'إعلان-' + nid + '.' + ATT_TYPES[img.t])); cell = 'صورة الإعلان | ' + fl.getId(); }
      if (vid) { const fl = attDir_().createFile(Utilities.newBlob(vid.bytes, vid.t, 'إعلان-' + nid + '.' + ANN_VT[vid.t])); cell = 'فيديو الإعلان | ' + fl.getId(); }
      sh.appendRow([nid, new Date(), title, text, cell, ANN_AUD[aud], from ? "'" + from : '', to ? "'" + to : '', 'ظاهر']);
      return { ok: true, id: nid };
    }
    if (b.action === 'ann_set') {
      const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [], i = ids.indexOf(id); if (i < 0) return { ok: false, err: 'no' };
      if (b.del === true) { const fid = idOf_(sh.getRange(i + 2, 5).getValue()); if (fid) { try { DriveApp.getFileById(fid).setTrashed(true); } catch (x) {} } sh.deleteRow(i + 2); return { ok: true }; }
      sh.getRange(i + 2, 9).setValue(b.on === true ? 'ظاهر' : 'موقوف'); return { ok: true };
    }
    return { ok: false, err: 'bad' };
  } finally { lock.releaseLock(); }
}

/* ===== الآيبانات ===== */
function ibanOk_(x) {
  if (!/^SA\d{22}$/.test(x)) return false;
  const r = x.slice(4) + x.slice(0, 4); let m = 0;
  for (const ch of r) { const n = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch; for (const d of n) m = (m * 10 + Number(d)) % 97; }
  return m === 1;
}
function saveIban_(iq, name, iban, bank, holder, phone, no) {
  const ss = ss_(); let sh = ss.getSheetByName('الآيبانات');
  if (!sh) { sh = ss.insertSheet('الآيبانات'); sh.getRange(1, 1, 1, 8).setValues([['رقم الإقامة', 'الاسم', 'الآيبان', 'البنك', 'صاحب الحساب', 'الجوال', 'آخر تحديث', 'رقم الطلب']]).setFontWeight('bold').setBackground('#15803d').setFontColor('#ffffff'); sh.setFrozenRows(1); sh.setRightToLeft(true); sh.setColumnWidth(3, 230); }
  const row = ["'" + iq, name, "'" + iban, bank, holder, "'" + phone, new Date(), no];
  const n = sh.getLastRow(); const iqs = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0])) : [];
  const i = iqs.indexOf(iq);
  if (i >= 0) sh.getRange(i + 2, 1, 1, 8).setValues([row]); else sh.appendRow(row);
}
