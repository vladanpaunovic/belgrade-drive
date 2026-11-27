"""Render game dialogue locally with synthetic Serbian voices on Apple Silicon."""

import json
import sys
from collections import defaultdict
from pathlib import Path

import mlx.core as mx
import soundfile as sf
import torch
from omnivoice.mlx import OmniVoiceMLX


# Each actor starts from an original, generated reference to keep their voice
# consistent across scenes. The references contain no recordings of real people.
CAST = {
    "miki": (55, "male, middle-aged, low pitch", .99,
             "Čekaj malo. Sad sam kod Studentskog trga. Ajde sedni, da ti kažem šta se jutros desilo."),
    "caci": (830, "male, young adult, moderate pitch", 1.07,
             "E, čekaj. Ko treba prvi da se javi? Rekli su mi da čekam ovde, pa sam ostao."),
    "student": (306, "female, young adult, moderate pitch", 1.02,
                "Evo me kod ulaza. Sačekaj da prođe autobus, pa ćemo preko ulice. Imam i beleške."),
    "komsija": (454, "male, middle-aged, moderate pitch", 1.03,
                "E, komšija! Jesi našao mesto dole? Javi ako vidiš da se neko isparkirao."),
    "komsinica": (561, "female, middle-aged, moderate pitch", 1.05,
                  "Gde si pošla, bre? Sačekaj da prođe autobus. Posle imaš prelaz, tu kod pekare."),
    "vera": (231, "female, middle-aged, low pitch", .98,
             "Samo polako, molim te. Ostavila sam ti slike u kaseti. Nemoj da ih zaboraviš."),
    "zika": (423, "male, elderly, low pitch", .96,
             "Vidi ti ovo. Tu smo nekad sedeli do mraka. Sad nemaš gde ni da spustiš kafu."),
    "jelena": (806, "female, young adult, moderate pitch", 1.03,
               "Evo me, preko puta. Stižem čim prođe crveno. Ostavi mi onu stolicu do prozora."),
    "rade": (262, "male, middle-aged, very low pitch", .99,
             "Polako, ima vremena. Prvo da sklonimo kola, pa ćemo da vidimo šta lupa."),
    "luka": (344, "male, young adult, moderate pitch", 1.07,
             "E, nisam zaboravio. Imam ključ kod sebe. Dođi iza zgrade, tu sam."),
    "branka": (47, "female, elderly, moderate pitch", 1.01,
               "Nemoj da mi stojiš na vratima. Uđi, sinko. Samo da sklonim ovu kesu sa stolice."),
    "dule": (394, "male, middle-aged, low pitch", 1.05,
             "Ajde, skloni se malo. Staje auto, staje autobus. Sve staje samo mi moramo da čekamo."),
    "vucicevic": (743, "male, middle-aged, moderate pitch", 1.04,
                  "Samo malo! Pogledajte ovo. Sad će svi da vide šta piše na prvoj strani."),
    "brnabic": (313, "female, middle-aged, moderate pitch", 1.04,
                "Dogovorili smo se da to bude na portalu. Proverite dokument. Jeste li ga dobili?"),
    "vucic": (826, "male, middle-aged, moderate pitch", .94,
              "Dajte mi još trenutak. Važno je da ljudi čuju celu stvar. Onda možemo dalje."),
    "bakarec": (668, "male, middle-aged, moderate pitch", 1.04,
                "Priđite bliže da se vidi. Prvo pogledajte ovu sliku. Posle ću vam pokazati i drugu."),
    "jovanov": (510, "male, middle-aged, low pitch", 1.09,
                "Samo malo, javio sam se prvi. Pogledajte spisak, lepo tamo piše kojim redom idemo."),
    "milica": (859, "female, young adult, moderate pitch", 1.02,
               "Ćao, tu sam. Možeš li da doneseš svesku? Da proverimo ko sutra ide do škole."),
    "radeta": (492, "female, elderly, low pitch", .97,
               "Pogledajte datum, molim vas. Stavila sam primerke u različite fascikle da se ne pomešaju."),
    "seselj": (931, "male, elderly, very low pitch", .99,
               "Donesite još jednu kutiju. Nisu sve knjige stale u prvu. Samo pazite, teška je."),
}


def spoken_text(line):
    # Use the elision people actually say. Keep the standard spelling in captions.
    return line.replace("Je l’ ", "Jel ").replace("je l’ ", "jel ")


def delivery_speed(clip_id, speed):
    if "-impact-" in clip_id or "-traffic-angry" in clip_id:
        return speed * 1.12
    if clip_id == "satire-vucic-1":
        return speed * .84
    if clip_id.startswith("courier-stay-"):
        return speed * .96
    return speed


def render(model_path, manifest, output):
    torch.set_num_threads(4)
    jobs = json.loads(manifest.read_text(encoding="utf-8"))
    by_speaker = defaultdict(list)
    for job in jobs:
        by_speaker[job["speaker"]].append(job)

    model = OmniVoiceMLX.from_pretrained(str(model_path))
    for speaker, lines in by_speaker.items():
        seed, design, speed, anchor = CAST[speaker]
        mx.random.seed(seed)
        reference = model.generate(text=anchor, language="sr", instruct=design, num_step=24)[0]
        prompt = model.create_voice_clone_prompt(
            (torch.from_numpy(reference).unsqueeze(0), model.sampling_rate), ref_text=anchor,
        )
        for line in lines:
            mx.random.seed(seed)
            recording = model.generate(
                text=spoken_text(line["text"]),
                language="sr",
                voice_clone_prompt=prompt,
                speed=delivery_speed(line["id"], speed),
                num_step=24,
            )[0]
            sf.write(output / f'{line["id"]}.wav', recording, model.sampling_rate)
        print(f"Rendered {speaker} ({len(lines)} lines)", flush=True)


if __name__ == "__main__":
    render(*(Path(argument) for argument in sys.argv[1:]))
