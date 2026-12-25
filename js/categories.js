// Categories and the keyword rules used to sort imported operations.

export const EXPENSE = ['Food', 'Transport', 'Shopping', 'Entertainment', 'Subscriptions', 'Education', 'Health', 'Other'];
export const INCOME = ['Salary', 'Freelance', 'Gifts', 'Refund', 'Other income'];
export const TYPES = ['expense', 'income', 'transfer'];
/** How a transfer moves the available balance. Never counted as income or expense. */
export const DIRS = { out: 'To reserve', in: 'From reserve', neutral: 'Between cards' };

export const catOf = (type, c) =>
  type === 'transfer' ? '' : (type === 'income' ? INCOME : EXPENSE).includes(c) ? c : type === 'income' ? 'Other income' : 'Other';

export const norm = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// JavaScript's \b only knows Latin letters, so it is widened here to any alphabet.
const L = '[\\p{L}\\p{N}]';
const wide = rules => rules.map(([c, re]) => [c, new RegExp(re.source.replace(/\\b/g, `(?:(?<=${L})(?!${L})|(?<!${L})(?=${L}))`), 'iu')]);

// First match wins, so narrower groups come first.
const RULES = wide([
  ['Subscriptions', /netflix|spotify|youtube|apple\.com|itunes|icloud|google (one|play|storage)|openai|chatgpt|claude|anthropic|telegram prem|яндекс.?плюс|yandex.?plus|\bivi\b|okko|megogo|кинопоиск|patreon|adobe|notion|github|playstation|\bpsn\b|xbox|steam(?!er)|подписк|subscription|beeline|билайн|\btele2\b|теле2|\baltel\b|алтел|kcell|\bactiv\b|\bактив\b|казахтелеком|kazakhtelecom|\bizi\b/i],
  ['Transport', /yandex.?(go|taxi)|яндекс.?(go|такси)|indrive|индрайв|\buber\b|\btaxi|такси|\bonay\b|онай|\bавтобус|\bmetro\b(?! cash)|метрополитен|\bbus\b|\bbolt\b|qazaq ?oil|казмунай|kazmunay|\bкмг\b|helios|гелиос|sinooil|\bгаз ?ойл|\bазс\b|\bgas station|бензин|парков|parking|air ?astana|flyarystan|\bscat\b|\bктж\b|railways|билет.*(поезд|авиа)|aviata|самокат|\bjet\b|whoosh/i],
  ['Health', /аптек|apteka|pharma|дәріхана|europharma|биосфера|biosfera|садыхан|клиник|clinic|стомат|dental|\bdent|медицин|medical|больниц|hospital|invivo|инвиво|olymp|олимп|doctor|доктор|фитнес|fitness|\bgym\b|invictus|спортзал/i],
  ['Education', /coursera|udemy|stepik|skillbox|skillfactory|duolingo|университет|universit|\bкурс(ы)?\b|\bcourse|школа|school|колледж|college|книг|\bbooks?\b|bookstore|меломан|meloman|\bmarwin|репетитор|\bielts|toefl|обучени/i],
  ['Entertainment', /kinopark|кинопарк|chaplin|чаплин|cinema|кинотеатр|\bкино\b|\bkino\b|ticketon|тикетон|театр|theat|концерт|concert|\bbowling|боулинг|караоке|karaoke|\bbar\b|\bpub\b|\bпаб\b|nightclub|playzone|музей|museum|зоопарк/i],
  ['Food', /magnum|магнум|\bsmall\b|смолл|galmart|галмарт|ramstore|рамстор|toimart|\bметро кэш|metro cash|\banvar|анвар|\bskif|супермаркет|supermarket|минимаркет|minimarket|продукт|grocery|azyk|азык|glovo|глово|wolt|вольт|chocofood|кафе|cafe|кофе|coffee|starbucks|ресторан|restaurant|\bkfc\b|burger|бургер|mcdonald|\bi'?m\b|pizza|пицц|dodo|додо|суши|sushi|донер|doner|столов|canteen|пекарн|bakery|\bеда\b|lunch|dinner|обед|обід|\bfood|шашлык|самса|шаурм/i],
  ['Shopping', /kaspi ?(магазин|shop|жума)|каспи магазин|wildberries|\bwb\b|\bozon|озон|aliexpress|alibaba|temu|\bzara\b|\bh ?& ?m\b|waikiki|defacto|technodom|технодом|sulpak|сулпак|mechta|мечта|alser|алсер|\bikea|leroy|леруа|sephora|золотое яблоко|goldapple|\bflip\b|одежд|clothes|обув|shoes|adidas|nike|intertop|спортмастер|sportmaster|\bmall\b|магазин|\bstore\b|\bshop\b/i],
]);
const INCOME_RULES = wide([
  ['Salary', /зарплат|заработн|жалақы|salary|payroll|аванс|оклад/i],
  ['Refund', /возврат|refund|қайтар|cashback|кэшбэк|кешбэк|отмена/i],
  ['Freelance', /фриланс|freelance|upwork|гонорар|invoice/i],
  ['Gifts', /подар|gift|сыйл/i],
]);

export function guessCategory(type, text) {
  if (type === 'transfer') return '';
  for (const [c, re] of type === 'income' ? INCOME_RULES : RULES) if (re.test(text)) return c;
  return catOf(type, '');
}
