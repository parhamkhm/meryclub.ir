/* ============================================================================
   MERY COFFEE CLUB — MENU DATA
   ----------------------------------------------------------------------------
   THIS IS THE ONLY FILE YOU NEED TO EDIT TO UPDATE THE MENU.

   To add a price:   change   price: null      to   price: 120
   (In thousands of Toman, as on the printed menu — 120 shows as ۱۲۰٬۰۰۰
   تومان. Numbers only, no commas, no "تومان". The site formats it for you.)
   Two sizes (e.g. single / double):   price: [150, 170]
   Price depends on the order:          price: "variable"

   To hide an item temporarily:   add   hidden: true
   To mark an item as a favourite: add   signature: true
   To highlight with the amber "پیشنهاد مری" pill: add   promo: true
   To add a short description:     add   note: { fa: "...", en: "..." }

   After editing, just save the file and refresh the page.
   ========================================================================== */

const MERY_CURRENCY = {
  fa: "تومان",
  en: "Toman",
  // Prices are written in the data below WITHOUT the trailing zeros you may
  // be used to. Set this to 1 if you enter full rials, or 1000 if you enter
  // prices in thousands. Default assumes you type the full Toman amount.
  multiplier: 1000,
};

const MERY_MENU = [
  {
    id: "warm-coffee",
    name: { en: "Warm Coffee", fa: "قهوه گرم" },
    items: [
      { en: "Espresso Classic",   fa: "اسپرسو کلاسیک",  price: [180, 190], img: "espresso-classic-4d0cf2" },
      { en: "Espresso Premium",   fa: "اسپرسو پریمیوم", price: [245, 255], img: "espresso-premium-8b2f0f" },
      { en: "Americano",          fa: "آمریکانو",       price: 200, img: "americano-13436c" },
      { en: "Cappuccino",         fa: "کاپوچینو",       price: 240, img: "cappuccino-4dda99" },
      { en: "Latte",              fa: "لاته",           price: 260, img: "latte-18c0d2" },
      { en: "Cortado",            fa: "کورتادو",        price: 235, img: "cortado-cbf003" },
      { en: "Espresso Chocolate", fa: "اسپرسو شکلات",   price: 220, img: "espresso-chocolate-a000a5" },
      { en: "Mocha",              fa: "موکا",           price: 290, img: "mocha-b153fb" },
      { en: "Dalgona",            fa: "دالگونا",        price: 330, img: "dalgona-671203" },
    ],
  },
  {
    id: "iced-coffee",
    name: { en: "Iced Coffee", fa: "قهوه سرد" },
    items: [
      { en: "Iced Americano",         fa: "آیس آمریکانو",       price: 215, img: "iced-americano-1ee43b" },
      { en: "Iced Latte",             fa: "آیس لاته",           price: 275, img: "iced-latte-ef151f" },
      { en: "Iced Mocha",             fa: "آیس موکا",           price: 305, img: "iced-mocha-3dfa88" },
      { en: "Iced Caramel Macchiato", fa: "آیس کارامل ماکیاتو", price: 310, img: "iced-caramel-macchiato-b0c064" },
      { en: "Affogato",               fa: "آفوگاتو",            price: 290, img: "affogato-d09bb9" },
      { en: "Iced Dalgona",           fa: "آیس دالگونا",        price: 345, img: "iced-dalgona-7898c2" },
      { en: "Iced Romano",            fa: "آیس رومانو",         price: 235, img: "iced-romano-590290" },
    ],
  },
  {
    id: "smoothies",
    name: { en: "Smoothies", fa: "اسموتی" },
    items: [
      { en: "Strawberry Smoothie",  fa: "اسموتی توت‌فرنگی", price: 300, img: "strawberry-smoothie-ff8933" },
      { en: "Mango Smoothie",       fa: "اسموتی انبه",      price: 300, img: "mango-smoothie-f7bae5" },
      { en: "Mery Mix Smoothie (Seasonal Fruit)", fa: "میکس مری (میوه‌های فصل)", price: 330, img: "mery-mix-smoothie-3b5d47" },
      { en: "Mixed Berry Smoothie", fa: "اسموتی بری میکس",  price: null, img: "mixed-berry-smoothie-b69530" },
      { en: "Tropical Smoothie",    fa: "اسموتی استوایی",   price: null, img: "tropical-smoothie-868709" },
    ],
  },
  {
    id: "mocktails",
    name: { en: "Mocktails", fa: "ماکتیل" },
    items: [
      { en: "Classic Mojito",      fa: "موهیتو کلاسیک",    price: 235, img: "classic-mojito-3bf40d" },
      { en: "Mojito Passion Fruit",fa: "موهیتو پشن فروت",  price: 265, img: "mojito-passion-fruit-9a5644" },
      { en: "Blue Lagoon",         fa: "بلو لاگون",        price: 210, img: "blue-lagoon-649f68" },
      { en: "Strawberry Spark",    fa: "استرابری اسپارک",  price: 270, img: "strawberry-spark-a1920f" },
      { en: "Mery Berry",          fa: "مری بری",          price: null, signature: true },
      { en: "Mery Yoohoo",         fa: "مری یوهویی",       price: "variable" },
      { en: "Custom Drink",        fa: "نوشیدنی دلخواه",   price: "variable", img: "custom-drink-715539" },
    ],
  },
  {
    id: "matcha-bar",
    name: { en: "Matcha Bar", fa: "ماچا بار" },
    items: [
      { en: "Matcha Latte",            fa: "ماچا لاته",           price: 290, img: "matcha-latte-dd305d" },
      { en: "Strawberry Matcha", fa: "ماچا توت‌فرنگی", price: 360, img: "strawberry-matcha-latte-0a22a6" },
      { en: "Matcha Affogato",         fa: "ماچا آفوگاتو",        price: 340, img: "matcha-affogato-5456a1" },
      { en: "Matcha Mango",            fa: "ماچا انبه",           price: 375, img: "matcha-mango-059b4c" },
    ],
  },
  {
    id: "milkshakes",
    name: { en: "Milkshakes", fa: "شیک" },
    items: [
      { en: "Strawberry",    fa: "توت‌فرنگی",   price: 395, img: "strawberry-shake-330fd7" },
      { en: "Chocolate",     fa: "شکلات",       price: 410, img: "chocolate-shake-163bf7" },
      { en: "Vanilla",       fa: "وانیل",       price: 290, img: "vanilla-shake-5a192d" },
      { en: "Caramel",       fa: "کارامل",      price: 290, img: "caramel-shake-dec645" },
      { en: "Hazelnut",      fa: "فندق",        price: 290, img: "hazelnut-shake-52a542" },
      { en: "Nutella",       fa: "نوتلا",       price: 360, img: "nutella-shake-889ae4" },
      { en: "Oreo",          fa: "اورئو",       price: 420, img: "oreo-shake-5506fb" },
      { en: "Peanut Butter", fa: "بادام زمینی", price: 430, img: "peanut-butter-shake-7a7420" },
      { en: "Lotus Biscoff", fa: "لوتوس",       price: 420, img: "lotus-biscoff-shake-6555d8" },
      { en: "Banana",        fa: "موز",         price: 360, img: "banana-shake-3c2baf" },
      { en: "Mango",         fa: "انبه",        price: 445, img: "mango-shake-9ccea1" },
      { en: "Espresso",      fa: "اسپرسو",      price: 380, img: "espresso-shake-3397dd" },
    ],
  },
  {
    id: "hot-drinks",
    name: { en: "Hot Drinks", fa: "نوشیدنی گرم" },
    items: [
      { en: "Lahijan Black Tea",       fa: "چای سیاه لاهیجان",   price: 115, img: "black-tea-3256b0" },
      { en: "Saffron Karak Tea",       fa: "چای کرک زعفرانی",    price: 270, img: "karak-tea-a3c302" },
      { en: "Green Tea",       fa: "چای سبز",    price: 190, img: "green-tea-79437d" },
      { en: "Chamomile",       fa: "بابونه",     price: 180, img: "chamomile-15b3fe" },
      { en: "Borage",          fa: "گل گاوزبان", price: 220, img: "borage-350a01" },
      { en: "Peppermint",      fa: "نعناع",      price: 180, img: "peppermint-564951" },
      { en: "Saffron Tea",     fa: "چای زعفران", price: 180, img: "saffron-tea-b66150" },
      { en: "Masala Tea",      fa: "چای ماسالا", price: 270, img: "masala-tea-4bbe06" },
      { en: "Hot Chocolate",   fa: "هات چاکلت",  price: 270, img: "hot-chocolate-935c79" },
      { en: "White Chocolate", fa: "وایت چاکلت", price: 270, img: "white-chocolate-d9471b" },
      { en: "Hot Lotus",       fa: "هات لوتوس",  price: 290, img: "hot-lotus-d12c73" },
      { en: "Matcha Latte",    fa: "ماچا لاته",  price: 250, img: "matcha-latte-hot-3df7b6" },
    ],
  },
  {
    id: "iced-tea",
    name: { en: "Iced Tea", fa: "آیس تی" },
    items: [
      { en: "Iced Tea",            fa: "آیس تی",           price: 140, img: "iced-tea-0a6070" },
      { en: "Iced Lemon Tea",      fa: "آیس لمون تی",      price: 170, img: "iced-lemon-tea-0eaa40" },
      { en: "Mery Strawberry Tea", fa: "مری استرابری تی",  price: 195, signature: true, img: "mery-strawberry-tea-6c0e14" },
    ],
  },
  {
    id: "dessert",
    name: { en: "Dessert", fa: "دسر" },
    items: [
      { en: "Cheesecake", fa: "چیز کیک",  price: 290, img: "cheesecake-8b79a2" },
      { en: "Jar Cake",   fa: "جار کیک",  price: 240, img: "jar-cake-46f4e7" },
      { en: "Tiramisu",   fa: "تیرامیسو", price: 270, img: "tiramisu-ffab0d" },
    ],
  },
  {
    id: "breakfast",
    name: { en: "Breakfast", fa: "صبحانه" },
    items: [
      { en: "Fried Eggs", fa: "نیمرو ساده", price: 185, img: "fried-eggs-8c117e" },
      { en: "Dill Fried Eggs", fa: "نیمرو شویدی", price: 195, img: "dill-fried-eggs-d0b2f4" },
      { en: "Fried Eggs with Dates", fa: "نیمرو خرما", price: 225, img: "fried-eggs-with-dates-67de28" },
      { en: "Persian Omelette", fa: "املت", price: 210, img: "persian-omelette-5abd8c" },
      { en: "Mery Special Omelette", fa: "املت مخصوص مری", price: 450, img: "mery-special-omelette-be4057" },
      { en: "Sausage and Eggs", fa: "سوسیس تخم‌مرغ", price: 390, img: "sausage-and-eggs-865af7" },
      { en: "Sausage and Eggs with Tomato Paste", fa: "سوسیس تخم‌مرغ ربی", price: 420, img: "sausage-and-eggs-with-tomato-paste-cd7fc9" },
      { en: "Tomato, Pickles and Sour Orange", fa: "سرویس گوجه، خیارشور و نارنج", price: 90, img: "tomato-pickles-and-sour-orange-66212b" },
      { en: "Small Breakfast Tea", fa: "چای صبحانه کوچک", price: 50, img: "small-breakfast-tea-bc8f97" },
      { en: "Large Breakfast Tea", fa: "چای صبحانه بزرگ", price: 70, img: "large-breakfast-tea-0322f2" },
    ],
  },
  {
    id: "gile-bar",
    name: { en: "Gile Bar", fa: "گیله‌بار" },
    items: [
      { en: "Dollar Limoo",   fa: "دلار لیمو",    price: null },
      { en: "Naranj Nana",    fa: "نارنج نعنا",   price: null },
      { en: "Abghoore Dollar",fa: "آبعوره دلار",  price: null },
      { en: "Gile Mix",       fa: "گیله میکس",    price: null, promo: true },
    ],
  },
];
