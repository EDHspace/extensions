// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CardImageTile, ColorIdentityPicker, SearchInput, Tabs, type IdentityColor } from "../index";

afterEach(cleanup);

it("wraps keyboard focus and selection together without trapping Tab", () => {
    function Views() {
        const [value, setValue] = useState("cards");
        return <Tabs label="Browse" value={value} onValueChange={setValue} items={[
            { id: "cards", label: "Cards", content: "Search here" },
            { id: "terms", label: "Terms", content: "Glossary" },
            { id: "saved", label: "Saved", content: "Shortlist" },
        ]} />;
    }
    render(<Views />);
    const tabs = screen.getAllByRole("tab");
    tabs[0].focus();
    for (const [key, index] of [["ArrowLeft", 2], ["ArrowRight", 0], ["End", 2], ["Home", 0]] as const) {
        fireEvent.keyDown(document.activeElement!, { key });
        expect(document.activeElement).toBe(tabs[index]);
        expect(tabs.map((tab) => tab.tabIndex)).toEqual(tabs.map((_, i) => i === index ? 0 : -1));
        expect(tabs[index].getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tabpanel", { name: tabs[index].textContent! }).id)
            .toBe(tabs[index].getAttribute("aria-controls"));
    }
    expect(fireEvent.keyDown(tabs[0], { key: "Tab" })).toBe(true);
    fireEvent.click(tabs[1]);
    expect(screen.getByRole("tabpanel").textContent).toBe("Glossary");
});

it("emits search edits and canonical WUBRG selections, including deselection", () => {
    function Filters() {
        const [value, setValue] = useState("");
        const [colors, setColors] = useState<IdentityColor[]>([]);
        return <>
            <SearchInput value={value} onValueChange={setValue} label="Search cards" />
            <ColorIdentityPicker value={colors} onValueChange={setColors} />
            <output>{value}:{colors.join("")}</output>
        </>;
    }
    render(<Filters />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search cards" }), { target: { value: "refill" } });
    const blue = screen.getByRole("checkbox", { name: "Blue" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Green" }));
    fireEvent.click(blue);
    expect(screen.getByRole("status").textContent).toBe("refill:UG");
    fireEvent.click(blue);
    expect(screen.getByRole("status").textContent).toBe("refill:G");
});

it("keeps a tile selectable when art fails and retries a different printing", () => {
    const onSelect = vi.fn();
    const tile = (src: string) => <CardImageTile name="Island" imageUrl={src} onSelect={onSelect} />;
    const { container, rerender } = render(tile("one.jpg"));
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Island/ }));
    expect(onSelect).toHaveBeenCalledOnce();
    rerender(tile("two.jpg"));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("two.jpg");
});
