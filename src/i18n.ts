import { parse } from './logic'
import type { RepeatUnit } from './types'

export type Lang = 'en' | 'ta'
const dict = {
  today: ['Today', 'இன்று'], fields: ['Fields', 'தோட்டம்'], money: ['Money', 'பணம்'], tasks: ['Tasks', 'வேலை'], more: ['More', 'மேலும்'],
  animals: ['Animals', 'கால்நடை'], supplies: ['Supplies', 'இருப்பு'], settings: ['Settings', 'அமைப்புகள்'],
  add: ['Add', 'சேர்'], save: ['Save', 'சேமி'], saving: ['Saving…', 'சேமிக்கிறது…'], cancel: ['Cancel', 'வேண்டாம்'], edit: ['Edit', 'திருத்து'],
  delete: ['Delete', 'நீக்கு'], confirmDelete: ['Tap again to delete', 'நீக்க மீண்டும் தொடவும்'], back: ['Back', 'பின்செல்'], none: ['None', 'இல்லை'],
  optional: ['optional', 'விருப்பம்'], saved: ['Saved', 'சேமிக்கப்பட்டது'], deleted: ['Deleted', 'நீக்கப்பட்டது'], notes: ['Notes', 'குறிப்பு'], date: ['Date', 'தேதி'],
  loading: ['Opening your farm…', 'உங்கள் பண்ணை திறக்கிறது…'], retry: ['Try again', 'மீண்டும் முயற்சி செய்'],
  errOffline: ['No connection. Nothing was saved. Check your signal and try again.', 'இணைப்பு இல்லை. எதுவும் சேமிக்கப்படவில்லை. சிக்னலைப் பார்த்து மீண்டும் முயலவும்.'],
  errSave: ['Could not save. Check the entries and try again.', 'சேமிக்க முடியவில்லை. பதிவுகளைச் சரிபார்த்து மீண்டும் முயலவும்.'],
  errLoad: ['Could not open the farm. Check your signal.', 'பண்ணையைத் திறக்க முடியவில்லை. சிக்னலைப் பார்க்கவும்.'],
  required: ['Fill this in', 'இதை நிரப்பவும்'], tooSmall: ['Must be more than 0', '0-ஐ விட அதிகமாக இருக்க வேண்டும்'], tooMuch: ['Only this much is left:', 'மீதம் இருப்பது:'],
  yourName: ['Your name', 'உங்கள் பெயர்'], farmName: ['Farm name', 'பண்ணை பெயர்'],
  backup: ['Backup', 'காப்புப் பிரதி'], backupBody: ['Saves all your farm records in one file on this device. Do this every month and keep the file safe.', 'உங்கள் பண்ணைப் பதிவுகள் அனைத்தையும் ஒரே கோப்பாக இந்தச் சாதனத்தில் சேமிக்கும். மாதம் ஒருமுறை செய்து, கோப்பைப் பாதுகாப்பாக வைக்கவும்.'],
  downloadBackup: ['Download backup', 'காப்புப் பிரதியைப் பதிவிறக்கு'], backupDone: ['Backup file created', 'காப்புக் கோப்பு உருவாக்கப்பட்டது'], backupFailed: ['Backup failed. Check your signal and try again.', 'காப்புப் பிரதி எடுக்க முடியவில்லை. சிக்னலைப் பார்த்து மீண்டும் முயலவும்.'],
  chooseBackup: ['Restore backup', 'காப்புப் பிரதியை மீட்டெடு'], restoreFrom: ['Backup from', 'காப்புப் பிரதி தேதி'], restoreCount: ['Records to put back or change', 'மீட்கப்படும் / மாற்றப்படும் பதிவுகள்'],
  restoreBody: ['Deleted records come back, and changed records return to how they were in this file. Records added since then stay.', 'நீக்கப்பட்ட பதிவுகள் திரும்ப வரும். மாற்றப்பட்ட பதிவுகள் இந்தக் கோப்பில் இருந்தபடி மாறும். அதன் பிறகு சேர்த்த பதிவுகள் அப்படியே இருக்கும்.'],
  restoreNow: ['Restore now', 'இப்போது மீட்டெடு'], restoring: ['Restoring…', 'மீட்டெடுக்கிறது…'], restoreDone: ['Backup restored', 'காப்புப் பிரதி மீட்கப்பட்டது'], restoreSame: ['Nothing to restore. Your farm already matches this backup.', 'மீட்டெடுக்க எதுவும் இல்லை. உங்கள் பண்ணை ஏற்கனவே இந்தக் காப்புப் பிரதியுடன் பொருந்துகிறது.'],
  restoreBadFile: ['This is not an AgriTracker backup file.', 'இது AgriTracker காப்புக் கோப்பு அல்ல.'], restoreFailed: ['Restore stopped before finishing. Check your signal and choose the file again; repeating is safe.', 'மீட்டெடுப்பு முடியும் முன் நின்றது. சிக்னலைப் பார்த்து கோப்பை மீண்டும் தேர்ந்தெடுக்கவும்; மீண்டும் செய்வது பாதுகாப்பானது.'],
  dueNow: ['Do now', 'இப்போது செய்ய வேண்டியவை'], nothingDue: ['Nothing is due today.', 'இன்று செய்ய வேண்டிய வேலை இல்லை.'], comingUp: ['Next 7 days', 'அடுத்த 7 நாட்கள்'],
  runningLow: ['Running low', 'குறைந்து வருகிறது'], left: ['left', 'மீதம்'], thisMonth: ['This month', 'இந்த மாதம்'], record: ['Record', 'பதிவு செய்'], whatRecord: ['What do you want to record?', 'எதைப் பதிவு செய்ய வேண்டும்?'],
  expense: ['Expense', 'செலவு'], income: ['Income', 'வரவு'], profit: ['Profit', 'லாபம்'], loss: ['Loss', 'நஷ்டம்'], sale: ['Sale', 'விற்பனை'], harvest: ['Harvest', 'அறுவடை'], task: ['Task', 'வேலை'],
  useSupply: ['Supply used', 'பொருள் பயன்பாடு'], buySupply: ['Stock added', 'இருப்பு சேர்ப்பு'], animalRecord: ['Animal record', 'கால்நடை பதிவு'],
  addPlot: ['Add plot', 'தோட்டம் சேர்'], plotName: ['Plot name', 'தோட்டத்தின் பெயர்'], plotNameHint: ['For example, Well side', 'உதாரணம்: கிணற்றுப் பக்கம்'], area: ['Area', 'பரப்பளவு'], unit: ['Unit', 'அலகு'],
  cent: ['cents', 'சென்ட்'], acre: ['acres', 'ஏக்கர்'], noPlots: ['Add your first plot, then list the crops growing in it.', 'முதல் தோட்டத்தைச் சேர்த்து, அதில் உள்ள பயிர்களைப் பதிவு செய்யவும்.'],
  cropsHere: ['Crops here', 'இங்குள்ள பயிர்கள்'], noCropsHere: ['No crops listed in this plot yet.', 'இந்தத் தோட்டத்தில் பயிர்கள் இன்னும் சேர்க்கப்படவில்லை.'], addCrop: ['Add crop', 'பயிர் சேர்'], crop: ['Crop', 'பயிர்'], plot: ['Plot', 'தோட்டம்'],
  plants: ['plants', 'மரம்/செடி'], plantCount: ['Number of trees or plants', 'மரங்கள் / செடிகளின் எண்ணிக்கை'], plantedOn: ['Planted on', 'நட்ட தேதி'], cycle: ['Crop cycle', 'பயிர் சுழற்சி'], cycleHint: ['1 is the first planting. Raise it when the follow-on crop starts.', '1 என்பது முதல் நடவு. மறுதாம்பு தொடங்கும்போது உயர்த்தவும்.'],
  plotDeleteWarn: ['Deleting also removes its crops and harvests. Money entries stay.', 'நீக்கினால் இதன் பயிர்களும் அறுவடைப் பதிவுகளும் நீங்கும். பணப் பதிவுகள் இருக்கும்.'], plantingDeleteWarn: ['Deleting also removes its harvest records.', 'நீக்கினால் இதன் அறுவடைப் பதிவுகளும் நீங்கும்.'],
  harvests: ['Harvests', 'அறுவடைகள்'], noHarvests: ['No harvests recorded yet.', 'அறுவடை இன்னும் பதிவாகவில்லை.'], thisYear: ['This year', 'இந்த ஆண்டு'], product: ['Product', 'விளைபொருள்'], quantity: ['Quantity', 'அளவு'], cropAndPlot: ['Crop and plot', 'பயிர், தோட்டம்'], needPlanting: ['Add a plot and its crops in Fields first.', 'முதலில் தோட்டம் பகுதியில் தோட்டத்தையும் பயிர்களையும் சேர்க்கவும்.'],
  newCrop: ['New crop type', 'புதிய பயிர் வகை'], cropName: ['Crop name', 'பயிரின் பெயர்'], cropNameTa: ['Name in Tamil', 'தமிழில் பெயர்'], cropTypes: ['Crop types', 'பயிர் வகைகள்'], harvestUnit: ['Measured in', 'அளவிடும் அலகு'], cropDeleteWarn: ['Deleting removes this crop from every plot, with its harvests.', 'நீக்கினால் எல்லாத் தோட்டங்களிலிருந்தும் இந்தப் பயிரும் அறுவடைகளும் நீங்கும்.'],
  entries: ['Entries', 'பதிவுகள்'], byCrop: ['By crop', 'பயிர் வாரியாக'], month: ['Month', 'மாதம்'], year: ['Year', 'ஆண்டு'], amount: ['Amount (₹)', 'தொகை (₹)'], category: ['For', 'எதற்கு'], party: ['Paid to or bought by', 'யாருக்கு / யார் வாங்கியது'], noMoney: ['No money entries in this period.', 'இந்தக் காலத்தில் பணப் பதிவுகள் இல்லை.'], general: ['General farm', 'பண்ணை பொது'],
  previous: ['Previous', 'முந்தையது'], next: ['Next', 'அடுத்தது'], type: ['Type', 'வகை'],
  addTask: ['Add task', 'வேலை சேர்'], taskTitle: ['What needs doing?', 'என்ன வேலை?'], dueOn: ['Due on', 'செய்ய வேண்டிய தேதி'], repeats: ['Repeats', 'மீண்டும் வரும்'], once: ['Once only', 'ஒரு முறை மட்டும்'], every: ['Every', 'ஒவ்வொரு'],
  day: ['days', 'நாள்'], week: ['weeks', 'வாரம்'], months: ['months', 'மாதம்'], years: ['years', 'ஆண்டு'], tomorrow: ['Tomorrow', 'நாளை'], done: ['Done', 'முடிந்தது'], markDone: ['Mark done', 'முடிந்தது எனக் குறி'], lastDone: ['Last done', 'கடைசியாகச் செய்தது'], recentlyDone: ['Recently finished', 'சமீபத்தில் முடிந்தவை'], undo: ['Undo', 'மீட்டெடு'], noTasks: ['No open tasks. Add one, or pick a suggestion below.', 'நிலுவை வேலைகள் இல்லை. புதிதாகச் சேர்க்கவும் அல்லது கீழே தேர்ந்தெடுக்கவும்.'], upcoming: ['Later', 'பின்னர்'], suggestions: ['Suggestions', 'பரிந்துரைகள்'], suggestHint: ['Starting points only. Set the dates that suit your farm.', 'இவை தொடக்க யோசனைகள் மட்டுமே. உங்கள் பண்ணைக்கு ஏற்ற தேதிகளை அமைக்கவும்.'],
  sIrrigate: ['Irrigation', 'நீர்ப்பாசனம்'], sManure: ['Manuring', 'உரமிடுதல்'], sWeed: ['Weeding', 'களை எடுத்தல்'], sSpray: ['Pest and disease check', 'பூச்சி, நோய் பரிசோதனை'], sCoconut: ['Coconut harvest', 'தேங்காய் பறித்தல்'], sBanana: ['Banana sucker removal', 'வாழைப் பக்கக்கன்று நீக்குதல்'], sNutmeg: ['Nutmeg collection', 'ஜாதிக்காய் சேகரிப்பு'], sAreca: ['Betel nut harvest', 'பாக்கு அறுவடை'],
  addAnimal: ['Add animal or group', 'கால்நடை சேர்'], animalName: ['Name or tag', 'பெயர் / அடையாள எண்'], animal: ['Animal', 'கால்நடை'], heads: ['How many', 'எத்தனை'], bornOn: ['Born on', 'பிறந்த தேதி'], noAnimals: ['Add an animal, or a group such as 20 hens.', 'ஒரு கால்நடையை அல்லது 20 கோழிகள் போன்ற குழுவைச் சேர்க்கவும்.'], animalDeleteWarn: ['Deleting also removes its records.', 'நீக்கினால் இதன் பதிவுகளும் நீங்கும்.'],
  cow: ['Cow', 'பசு'], buffalo: ['Buffalo', 'எருமை'], goat: ['Goat', 'ஆடு'], poultry: ['Poultry', 'கோழி'], other: ['Other', 'மற்றவை'], milk: ['Milk', 'பால்'], eggs: ['Eggs', 'முட்டை'], vaccine: ['Vaccination', 'தடுப்பூசி'], health: ['Health', 'உடல்நலம்'], litres: ['litres', 'லிட்டர்'], logTitle: ['Vaccine or treatment', 'தடுப்பூசி / சிகிச்சை'], nextDue: ['Next due', 'அடுத்த தேதி'], records: ['Records', 'பதிவுகள்'], noRecords: ['No records yet.', 'பதிவுகள் இன்னும் இல்லை.'],
  addSupply: ['Add supply', 'பொருள் சேர்'], supply: ['Supply', 'பொருள்'], supplyName: ['Name', 'பெயர்'], lowAt: ['Warn when this much is left', 'இந்த அளவு வந்தால் எச்சரி'], openingQty: ['Quantity now', 'இப்போதைய அளவு'], noSupplies: ['Add seed, fertiliser, feed or tools you keep in store.', 'சேமிப்பில் உள்ள விதை, உரம், தீவனம், கருவிகளைச் சேர்க்கவும்.'], used: ['Used', 'பயன்படுத்தியது'], added: ['Added', 'சேர்த்தது'], cost: ['Cost (₹), also saved in Money', 'விலை (₹), பணப் பகுதியிலும் சேமிக்கப்படும்'], history: ['History', 'வரலாறு'], needSupply: ['Add a supply first.', 'முதலில் ஒரு பொருளைச் சேர்க்கவும்.'], needAnimal: ['Add an animal first.', 'முதலில் ஒரு கால்நடையைச் சேர்க்கவும்.'], lowStock: ['Low', 'குறைவு'],
  nos: ['nos', 'எண்ணிக்கை'], kg: ['kg', 'கிலோ'], bunch: ['bunches', 'தார்'], litre: ['litres', 'லிட்டர்'], bag: ['bags', 'மூட்டை'], tonne: ['tonnes', 'டன்'], nut: ['Nut', 'கொட்டை'], mace: ['Mace', 'ஜாதிபத்திரி'], raw: ['Raw', 'பச்சை'], dried: ['Dried', 'உலர்ந்தது'],
  c_labour: ['Labour', 'கூலி'], c_fertiliser: ['Fertiliser and manure', 'உரம்'], c_plants: ['Seed and saplings', 'விதை, நாற்று'], c_pesticide: ['Pest and disease control', 'பூச்சி, நோய் மருந்து'], c_water: ['Water and power', 'நீர், மின்சாரம்'], c_transport: ['Transport', 'போக்குவரத்து'], c_tools: ['Tools and repairs', 'கருவி, பழுது'], c_feed: ['Animal feed', 'தீவனம்'], c_vet: ['Vet and medicine', 'கால்நடை மருத்துவம்'], c_crop_sale: ['Crop sale', 'விளைபொருள் விற்பனை'], c_milk_eggs: ['Milk and eggs', 'பால், முட்டை'], c_animal_sale: ['Animal sale', 'கால்நடை விற்பனை'], c_other: ['Other', 'மற்றவை'],
} satisfies Record<string, [string, string]>

export type Key = keyof typeof dict
export const has = (k: string): k is Key => k in dict

export function translator(lang: Lang) {
  const i = lang === 'ta' ? 1 : 0
  const locale = lang === 'ta' ? 'ta-IN' : 'en-IN'
  const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
  const paise = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return {
    lang,
    t: (k: Key) => dict[k][i],
    /** Units and products are stored as codes; ones the family typed are shown as they are. */
    label: (k: string | null | undefined) => (!k ? '' : has(k) ? dict[k][i] : k),
    num: (n: number) => num.format(n),
    rupees: (n: number) => `${n < 0 ? '−' : ''}₹${(Number.isInteger(n) ? num : paise).format(Math.abs(n))}`,
    late: (days: number) => (i ? `${days} நாள் தாமதம்` : `${days} ${days === 1 ? 'day' : 'days'} late`),
    every: (n: number, unit: RepeatUnit) =>
      i ? `${n} ${{ day: 'நாளுக்கு', week: 'வாரத்திற்கு', month: 'மாதத்திற்கு', year: 'ஆண்டுக்கு' }[unit]} ஒருமுறை` : n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`,
    date: (s: string, long = false) =>
      new Intl.DateTimeFormat(locale, long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short', year: s.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' }).format(parse(s)),
    period: (p: string) => (p.length === 4 ? p : new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(parse(p))),
  }
}
export type T = ReturnType<typeof translator>
