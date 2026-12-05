// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QuantityField } from "@/components/quantity-field";
import { ResourceQuantity } from "@/components/resource-quantity";
import fr from "@/dictionaries/fr.json";

const labels = {
  quantity: fr.resourcesAdmin.quantity,
  quantityMax: fr.resourcesAdmin.quantityMax,
  quantityHint: fr.resourcesAdmin.quantityHint,
};

describe("QuantityField", () => {
  it("exige une quantité, sauf avec « Un maximum »", () => {
    render(<QuantityField labels={labels} defaultQuantity={20} />);
    const qty = screen.getByLabelText("Quantité");
    expect(qty).toHaveValue(20);
    expect(qty).toBeRequired();
    expect(qty).toBeEnabled();
    fireEvent.click(screen.getByLabelText("Un maximum"));
    expect(qty).toBeDisabled();
    expect(qty).not.toBeRequired();
  });

  it("reprend l'état « Un maximum » enregistré", () => {
    render(<QuantityField labels={labels} defaultMax />);
    expect(screen.getByLabelText("Un maximum")).toBeChecked();
    expect(screen.getByLabelText("Quantité")).toBeDisabled();
  });
});

describe("ResourceQuantity", () => {
  const dict = fr.resources;
  it("affiche la quantité, « Un maximum » ou rien", () => {
    const { rerender, container } = render(
      <ResourceQuantity resource={{ quantity: 20, quantityMax: false }} dict={dict} />,
    );
    expect(container).toHaveTextContent("× 20");
    rerender(<ResourceQuantity resource={{ quantity: null, quantityMax: true }} dict={dict} />);
    expect(container).toHaveTextContent("Un maximum");
    rerender(<ResourceQuantity resource={{ quantity: null, quantityMax: false }} dict={dict} />);
    expect(container).toBeEmptyDOMElement();
  });
});
