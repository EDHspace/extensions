import type { IdentityColor } from "@edhspace/ui";

export const terms = {
    Ramp: ["acceleration", "more mana"],
    Draw: ["refill", "card advantage"],
    Removal: ["interaction", "spot answer"],
};

type Entry = {
    name: string;
    colors: IdentityColor[];
    roles: (keyof typeof terms)[];
    image: string;
    note: string;
};

export const cards: Entry[] = [
    { name: "Cultivate", colors: ["G"], roles: ["Ramp"],
        image: "https://cards.scryfall.io/normal/front/a/7/a78f5d3f-74d6-4ec1-89c4-e24639d3f4ba.jpg",
        note: "Find basic lands for this turn and the next." },
    { name: "Mind Stone", colors: [], roles: ["Ramp", "Draw"],
        image: "https://cards.scryfall.io/normal/front/0/9/091600ae-6578-4353-8e0f-d170f555bcd0.jpg",
        note: "Make mana early, then trade the artifact for a card." },
    { name: "Divination", colors: ["U"], roles: ["Draw"],
        image: "https://cards.scryfall.io/normal/front/c/b/cb3b35b8-f321-46d8-a441-6b9a6efa9021.jpg",
        note: "Turn one spell into two new cards." },
    { name: "Night's Whisper", colors: ["B"], roles: ["Draw"],
        image: "https://cards.scryfall.io/normal/front/8/c/8c8f954b-0da2-412c-ad7a-86225bb330ea.jpg",
        note: "Trade a little life for a fresh pair of cards." },
    { name: "Swords to Plowshares", colors: ["W"], roles: ["Removal"],
        image: "https://cards.scryfall.io/normal/front/4/6/4645eebf-c9fc-4ee7-b646-61dc1205b4b0.jpg",
        note: "Exile a creature, giving its controller life in exchange." },
    { name: "Terminate", colors: ["B", "R"], roles: ["Removal"],
        image: "https://cards.scryfall.io/normal/front/a/3/a3666439-e859-417b-b39e-5f14dbef81d8.jpg",
        note: "A two-color answer to a single creature." },
];

export function searchCards(query: string, identity: IdentityColor[]) {
    const text = query.trim().toLowerCase();
    return cards.filter((card) =>
        (!identity.length || card.colors.every((color) => identity.includes(color))) &&
        [card.name, ...card.roles.flatMap((role) => [role, ...terms[role]])]
            .some((term) => term.toLowerCase().includes(text))
    );
}
