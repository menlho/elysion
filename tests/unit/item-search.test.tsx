// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ItemSearch } from "@/components/item-search";
import { qualityClass } from "@/lib/resources/quality";
import fr from "@/dictionaries/fr.json";

const t = fr.resourcesAdmin;
const labels = {
  search: t.search,
  placeholder: t.searchPlaceholder,
  language: t.searchLanguage,
  loading: t.searchLoading,
  noResult: t.searchNoResult,
  unavailable: t.searchUnavailable,
  selected: t.searchSelected,
  clear: t.searchClear,
};

const items = [
  { id: 13510, name: "Flacon des Titans", quality: 1, icon: "inv_potion_62" },
  { id: 13512, name: "Flacon de suprématie", quality: 1, icon: null },
];

function setup(
  fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ items }))),
) {
  const { container } = render(
    <form>
      <ItemSearch labels={labels} defaultLang="fr" fetchImpl={fetchImpl} />
    </form>,
  );
  const hidden = (name = "itemId") =>
    container.querySelector<HTMLInputElement>(`input[name=${name}]`)!.value;
  return { fetchImpl, hidden, input: screen.getByRole("combobox", { name: "Objet" }) };
}

describe("ItemSearch", () => {
  it("suggère des objets en tapant et enregistre le choix à la souris", async () => {
    const { fetchImpl, hidden, input } = setup();
    const icons = () =>
      Array.from(document.querySelectorAll("img")).map((img) => img.getAttribute("src"));
    fireEvent.change(input, { target: { value: "f" } });
    fireEvent.change(input, { target: { value: "flacon" } });
    const option = await screen.findByRole("option", { name: /Flacon des Titans/ });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/wowhead/items?q=flacon&lang=fr");
    // Le mot tapé est surligné dans chaque suggestion.
    expect(option.querySelector("strong")).toHaveTextContent("Flacon");
    // Miniature dans la suggestion (le 2e objet sans icône garde un cadre vide).
    expect(icons()).toEqual(["https://wow.zamimg.com/images/wow/icons/medium/inv_potion_62.jpg"]);
    fireEvent.mouseDown(option);
    // La miniature de l'objet choisi reste à côté du champ.
    expect(icons()).toEqual(["https://wow.zamimg.com/images/wow/icons/medium/inv_potion_62.jpg"]);
    expect(input).toHaveValue("Flacon des Titans");
    expect(hidden()).toBe("13510");
    expect(hidden("itemIcon")).toBe("inv_potion_62");
    expect(hidden("itemQuality")).toBe("1");
    expect(screen.getByText("Objet Wowhead #13510 sélectionné.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retirer le lien" }));
    expect(hidden()).toBe("");
    expect(hidden("itemIcon")).toBe("");
    expect(hidden("itemQuality")).toBe("");
    expect(icons()).toEqual([]);
  });

  it("se pilote au clavier et change de langue", async () => {
    const { fetchImpl, hidden, input } = setup();
    fireEvent.click(screen.getByLabelText("en"));
    fireEvent.change(input, { target: { value: "flask" } });
    await screen.findByRole("listbox");
    expect(fetchImpl.mock.calls.at(-1)?.[0]).toBe("/api/wowhead/items?q=flask&lang=en");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", expect.stringContaining("opt-0"));
    fireEvent.keyDown(input, { key: "Enter" });
    expect(hidden()).toBe("13510");
    expect(screen.queryByRole("listbox")).toBeNull();

    // Taper à nouveau annule le lien précédent.
    fireEvent.change(input, { target: { value: "autre chose" } });
    expect(hidden()).toBe("");
    fireEvent.keyDown(input, { key: "Escape" });
  });

  it("garde les réponses en mémoire et suggère tout de suite parmi les objets déjà reçus", async () => {
    let release: () => void = () => {};
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes("titans")) await new Promise<void>((r) => (release = r));
      return new Response(JSON.stringify({ items }));
    });
    const { input } = setup(fetchImpl);
    fireEvent.change(input, { target: { value: "flacon" } });
    await screen.findByRole("option", { name: /Flacon des Titans/ });

    // Saisie plus précise : la suggestion connue s'affiche avant la réponse de Wowhead.
    fireEvent.change(input, { target: { value: "flacon des titans" } });
    expect(screen.getByRole("option", { name: /Flacon des Titans/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /suprématie/ })).toBeNull();
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
    release();
    await screen.findByRole("option", { name: /suprématie/ });

    // Retour à une saisie déjà faite : aucune nouvelle requête.
    fireEvent.change(input, { target: { value: "flacon" } });
    expect(screen.getByRole("option", { name: /suprématie/ })).toBeInTheDocument();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("annonce l'absence de résultat ou une panne, sans bloquer la saisie", async () => {
    const empty = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ items: [] })));
    const { input } = setup(empty);
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(await screen.findByText("Aucun objet trouvé.")).toBeInTheDocument();
  });

  it("signale que Wowhead ne répond pas", async () => {
    const down = vi.fn<typeof fetch>(async () => new Response("", { status: 502 }));
    const { input } = setup(down);
    fireEvent.change(input, { target: { value: "flacon" } });
    await waitFor(() => expect(screen.getByText(/Wowhead ne répond pas/)).toBeInTheDocument());
  });

  it("colore selon la qualité", () => {
    expect(qualityClass(4)).toBe("text-[#a335ee]");
    expect(qualityClass(42)).toBe("text-fg");
  });
});

describe("ItemSearch en modification", () => {
  it("garde l'icône et la qualité déjà enregistrées", () => {
    const { container } = render(
      <ItemSearch
        labels={labels}
        defaultLang="fr"
        defaultName="Flacon des Titans"
        defaultItemId={13510}
        defaultIcon="inv_potion_62"
        defaultQuality={1}
      />,
    );
    const value = (name: string) =>
      container.querySelector<HTMLInputElement>(`input[name=${name}]`)!.value;
    expect(value("itemIcon")).toBe("inv_potion_62");
    expect(value("itemQuality")).toBe("1");
    expect(container.querySelector("img")?.getAttribute("src")).toContain("inv_potion_62");
  });
});
