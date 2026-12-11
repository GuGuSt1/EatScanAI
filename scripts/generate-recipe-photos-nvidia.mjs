/**
 * Génère les photos studio manquantes des recettes du catalogue en WebP 800x450
 * via NVIDIA NIM (`black-forest-labs/flux.1-schnell`) — sans watermark.
 *
 * Usage :
 *   node scripts/generate-recipe-photos-nvidia.mjs
 *
 * Prérequis :
 *   NVIDIA_API_KEY dans l'environnement ou dans `.env.local` (clé gratuite sur https://build.nvidia.com).
 */
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUTPUT_DIR = path.resolve("public/meals/recipes");
const ENV_LOCAL_PATH = path.resolve(".env.local");
const INVOKE_URL =
  "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell";

function loadNvidiaKey() {
  if (process.env.NVIDIA_API_KEY?.trim()) {
    return process.env.NVIDIA_API_KEY.trim();
  }
  if (!existsSync(ENV_LOCAL_PATH)) return "";
  const lines = readFileSync(ENV_LOCAL_PATH, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    if (trimmed.slice(0, eqIdx).trim() === "NVIDIA_API_KEY") {
      return trimmed
        .slice(eqIdx + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

const MISSING_RECIPES = [
  {
    id: "cat-pancakes-avoine-banane-whey",
    seed: 102,
    prompt:
      "Overhead 45-degree editorial studio food photograph of fluffy golden oat pancakes stacked neatly on a speckled ceramic plate, topped with fresh banana coins, halved red strawberries, and a light drizzle of amber syrup, bright morning window light on a pale wood table, shallow depth of field, photorealistic, no text, no watermark",
  },
  {
    id: "cat-yaourt-grec-kiwi-noix",
    seed: 103,
    prompt:
      "Editorial studio food photograph of thick creamy white Greek yogurt in a handmade stoneware bowl, topped with bright green sliced kiwi wheels, crunchy walnut halves, and rolled oats, silver spoon beside on marble countertop, soft morning daylight, photorealistic, no text",
  },
  {
    id: "cat-brouillade-saumon-pain-complet",
    seed: 104,
    prompt:
      "Editorial studio breakfast photograph of soft folded scrambled eggs next to a seared cooked pink salmon fillet portion, one slice of toasted wholegrain brown bread, and sliced ripe red tomatoes on a light stoneware plate, morning wood table, natural daylight, photorealistic",
  },
  {
    id: "cat-smoothie-bowl-fraises-whey",
    seed: 105,
    prompt:
      "Editorial studio food photograph of a thick velvety pink strawberry banana smoothie bowl in a ceramic bowl topped neatly with halved fresh red strawberries, sliced banana coins, and whole roasted almonds, white marble surface, soft daylight, photorealistic",
  },
  {
    id: "cat-tartines-pb-pomme-cannelle",
    seed: 106,
    prompt:
      "Editorial studio food photograph of two thick toasted wholegrain bread slices spread with creamy roasted peanut butter, topped with thin red apple slices dusted with cinnamon, beside a small ceramic ramekin of white skyr yogurt, bright morning window light, wooden table, photorealistic",
  },
  {
    id: "cat-brunch-dinde-oeufs-tomates",
    seed: 107,
    prompt:
      "Editorial studio food photograph of a healthy fitness brunch plate with golden seared turkey breast slices, two sunny-side-up fried eggs, sliced red tomatoes, toasted wholemeal bread, and fresh orange segments on the side, ceramic plate on wood table, bright daylight, photorealistic",
  },
  {
    id: "cat-bowl-veggie-lentilles-tofu",
    seed: 108,
    prompt:
      "Editorial studio food photograph of a 100% plant-based vegan Buddha bowl with crispy golden seared diced firm tofu cubes, cooked green lentils, roasted red bell pepper dices, and sauteed green spinach leaves in a stoneware bowl on a wooden table, soft natural daylight, strictly vegan, photorealistic",
  },
  {
    id: "cat-buddha-bowl-pois-chiches-patate",
    seed: 109,
    prompt:
      "Editorial studio food photograph of a 100% plant-based vegan Buddha bowl in a ceramic bowl filled with crispy smoked-paprika roasted chickpeas, roasted orange sweet potato cubes, fanned green avocado slices, fresh baby spinach leaves, and diced ripe red tomatoes drizzled with olive oil, bright daylight, wood table, strictly vegan, photorealistic",
  },
  {
    id: "cat-dinde-riz-complet-poivron",
    seed: 110,
    prompt:
      "Editorial studio food photograph of grilled seasoned turkey escalope slices on a matte ceramic plate alongside fluffy cooked brown rice, sauteed diced red bell pepper, and green zucchini rounds, natural soft daylight on wooden table, photorealistic",
  },
  {
    id: "cat-salade-lentilles-oeufs-carottes",
    seed: 111,
    prompt:
      "Editorial studio food photograph of a French bistro salad in a ceramic bowl with cooked green lentils, two halved hard-boiled eggs showing golden yolks, shredded orange carrot ribbons, quartered tomatoes, and crunchy walnut halves, bright daylight on wood table, photorealistic",
  },
  {
    id: "cat-cabillaud-pommes-terre-haricots",
    seed: 112,
    prompt:
      "Editorial studio food photograph of a flaky steamed white Atlantic cod loin fillet garnished with lemon wedge and chopped parsley on a stoneware plate alongside boiled baby golden potatoes and crisp green beans, soft natural daylight on wood table, white fish fillet, photorealistic",
  },
  {
    id: "cat-boeuf-quinoa-courgette-tomate",
    seed: 113,
    prompt:
      "Editorial studio food photograph of seared lean minced beef browned on a ceramic dinner plate alongside fluffy cooked white quinoa, sauteed green zucchini slices, and diced fresh red tomatoes with herbs, warm natural daylight on wood table, photorealistic",
  },
  {
    id: "cat-salade-poulet-avocat-concombre",
    seed: 114,
    prompt:
      "Editorial studio food photograph of a fresh composed chicken salad bowl with sliced grilled chicken breast, ripe green avocado slices, crisp cucumber rounds, halved red tomatoes, fresh baby spinach leaves, and a light sprinkle of shredded Emmental cheese, marble surface, natural daylight, photorealistic",
  },
  {
    id: "cat-cabillaud-riz-complet-courgette",
    seed: 115,
    prompt:
      "Editorial studio food photograph of a pan-steamed flaky white cod fillet seasoned with herbs on a speckled ceramic plate beside steamed brown rice and tender sauteed green zucchini cubes, bright soft daylight, wood table, white fish fillet, photorealistic",
  },
  {
    id: "cat-thon-pommes-terre-tomate-oeuf",
    seed: 116,
    prompt:
      "Editorial studio food photograph of a traditional French Salade Nicoise in a wide ceramic bowl with flaked tuna chunks, boiled baby potato halves, blanched green beans, ripe red tomato wedges, and halved hard-boiled eggs, bright natural daylight, wood table, photorealistic",
  },
  {
    id: "cat-tofu-brocoli-riz-basmati",
    seed: 117,
    prompt:
      "Editorial studio food photograph of crispy golden pan-seared diced tofu cubes served over fluffy white basmati rice with steamed bright green broccoli florets and sliced sauteed carrots in a stoneware bowl, natural daylight, strictly vegan, photorealistic",
  },
  {
    id: "cat-saumon-quinoa-epinards",
    seed: 118,
    prompt:
      "Editorial studio food photograph of a pan-seared crispy pink salmon fillet served beside fluffy cooked quinoa and sauteed tender dark green spinach leaves on a minimalist stoneware plate, lemon wedge on side, soft natural daylight, wood table, photorealistic",
  },
  {
    id: "cat-dinde-haricots-pommes-terre",
    seed: 119,
    prompt:
      "Editorial studio food photograph of a herb-seared golden turkey escalope fillet on a ceramic dinner plate with roasted golden baby potatoes and steamed French green beans, natural warm daylight on wooden table, photorealistic",
  },
  {
    id: "cat-dhal-lentilles-carottes-riz",
    seed: 120,
    prompt:
      "Editorial studio food photograph of rich spiced golden lentil dhal stew simmered with tender carrot slices and diced tomatoes served in a stoneware bowl alongside steamed brown rice and fresh herbs, strictly vegan, natural daylight, wood table, photorealistic",
  },
  {
    id: "cat-omelette-courgette-pommes-terre",
    seed: 121,
    prompt:
      "Editorial studio food photograph of a golden pan-cooked potato and diced green zucchini egg tortilla omelette cut into wedges on a light ceramic plate, fresh parsley garnish, soft morning daylight on wooden table, photorealistic",
  },
  {
    id: "cat-boeuf-brocoli-riz-complet",
    seed: 122,
    prompt:
      "Editorial studio food photograph of stir-fried lean browned minced beef served alongside steamed bright green broccoli florets and fluffy cooked brown rice in a ceramic bowl, natural daylight on wooden table, photorealistic",
  },
  {
    id: "cat-snack-banane-peanut-butter",
    seed: 123,
    prompt:
      "Minimalist editorial studio food photograph of a fresh yellow banana sliced into diagonal coins on a small white ceramic plate next to a spoonful of smooth roasted peanut butter, bright soft daylight on white marble surface, photorealistic",
  },
  {
    id: "cat-snack-oeufs-durs-carottes",
    seed: 124,
    prompt:
      "Editorial studio food photograph of two peeled hard-boiled eggs sliced in halves showing bright golden yolks on a small ceramic plate next to crisp orange carrot sticks, sprinkle of sea salt, bright daylight, photorealistic",
  },
  {
    id: "cat-snack-yaourt-grec-pomme",
    seed: 125,
    prompt:
      "Editorial studio food photograph of a small clear glass bowl filled with thick creamy white Greek yogurt topped with fresh diced red apple cubes and a light dusting of cinnamon, wooden spoon beside on marble surface, soft daylight, photorealistic",
  },
];

async function generateOne(apiKey, recipe) {
  const res = await fetch(INVOKE_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: recipe.prompt,
      width: 1024,
      height: 576,
      steps: 4,
      seed: recipe.seed,
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${errText.slice(0, 160)}`);
  }

  const data = await res.json();
  const base64 = data?.artifacts?.[0]?.base64;
  if (!base64) {
    throw new Error("Réponse NVIDIA NIM sans artifact base64.");
  }

  const outPath = path.join(OUTPUT_DIR, `${recipe.id}.webp`);
  const inputBuffer = Buffer.from(base64, "base64");
  await sharp(inputBuffer)
    .resize(800, 450, { fit: "cover", position: "center" })
    .webp({ quality: 82 })
    .toFile(outPath);

  const size = statSync(outPath).size;
  if (size < 5 * 1024 || size > 150 * 1024) {
    throw new Error(`Taille WebP inattendue (${size} octets) pour ${recipe.id}`);
  }
  return size;
}

async function main() {
  const apiKey = loadNvidiaKey();
  if (!apiKey) {
    console.error(
      "NVIDIA_API_KEY manquant. Ajoute NVIDIA_API_KEY=\"nvapi-...\" dans .env.local (clé gratuite sur https://build.nvidia.com).",
    );
    process.exit(1);
  }

  mkdirSync(OUTPUT_DIR, { recursive: true });

  let generated = 0;
  let skipped = 0;
  for (const recipe of MISSING_RECIPES) {
    const outPath = path.join(OUTPUT_DIR, `${recipe.id}.webp`);
    if (existsSync(outPath) && statSync(outPath).size >= 5 * 1024) {
      skipped++;
      continue;
    }

    const size = await generateOne(apiKey, recipe);
    generated++;
    console.log(
      `[OK] ${recipe.id}.webp (${Math.round(size / 1024)} Ko) — total traités: ${generated + skipped}/${MISSING_RECIPES.length}`,
    );
  }

  console.log(
    `Terminé : ${generated} générée(s), ${skipped} déjà présente(s).`,
  );
}

main().catch((err) => {
  console.error("Erreur génération NVIDIA NIM:", err.message);
  process.exit(1);
});
