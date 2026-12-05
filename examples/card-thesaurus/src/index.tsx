import { useState } from "react";
import {
    ActionBar, Button, CardImageGrid, CardImageTile, ColorIdentityPicker,
    EmptyState, LabelChip, Panel, SearchInput, Tabs, type IdentityColor,
} from "@edhspace/ui";
import { cards, searchCards, terms } from "./catalog";

export default function CardThesaurus() {
    const [tab, setTab] = useState("browse");
    const [query, setQuery] = useState("");
    const [identity, setIdentity] = useState<IdentityColor[]>([]);
    const [saved, setSaved] = useState<string[]>([]);
    const results = searchCards(query, identity);

    function gallery(entries: typeof cards) {
        return <CardImageGrid label="Cards">{entries.map((card) =>
            <CardImageTile key={card.name} name={card.name} imageUrl={card.image}>
                <span>{card.note}</span>
                <span>{card.roles.map((role) => <LabelChip key={role}>{role}</LabelChip>)}</span>
                <Button aria-label={`Shortlist ${card.name}`} aria-pressed={saved.includes(card.name)}
                    onClick={() => setSaved((names) => names.includes(card.name)
                        ? names.filter((name) => name !== card.name) : [...names, card.name])}>
                    {saved.includes(card.name) ? "Shortlisted" : "Shortlist"}
                </Button>
            </CardImageTile>
        )}</CardImageGrid>;
    }

    return <Panel title="Card thesaurus">
        <p>Find different cards for the same job. Try “refill” or explore the glossary.</p>
        <Tabs label="Thesaurus views" value={tab} onValueChange={setTab} items={[
            { id: "browse", label: "Browse", content: <>
                <SearchInput label="Card name, role or synonym" value={query} onValueChange={setQuery} />
                <ColorIdentityPicker value={identity} onValueChange={setIdentity} />
                <p>No colors selected shows everything. Otherwise, cards must fit within those colors; colorless cards always fit.</p>
                <p role="status">{results.length} matching {results.length === 1 ? "card" : "cards"}</p>
                {results.length ? gallery(results) : <EmptyState title="No matches" action={
                    <Button onClick={() => { setQuery(""); setIdentity([]); }}>Clear filters</Button>
                }>Try another role or add a color.</EmptyState>}
            </> },
            { id: "glossary", label: "Glossary", content: <>
                <p>Choose a role or one of its synonyms to browse matching cards.</p>
                {Object.entries(terms).map(([role, synonyms]) => <section key={role}>
                    <h3>{role}</h3>
                    <ActionBar label={`${role} terms`}>{[role, ...synonyms].map((term) =>
                        <Button key={term} onClick={() => { setQuery(term); setTab("browse"); }}>{term}</Button>
                    )}</ActionBar>
                </section>)}
            </> },
            { id: "shortlist", label: `Shortlist (${saved.length})`, content: saved.length
                ? gallery(cards.filter((card) => saved.includes(card.name)))
                : <EmptyState title="Your shortlist is empty">Shortlist cards from Browse to compare them here.</EmptyState> },
        ]} />
    </Panel>;
}
