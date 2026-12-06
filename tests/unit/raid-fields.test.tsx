// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RaidFields } from "@/components/raid-fields";

const labels = {
  instance: "Raid",
  startsAt: "Date et heure (Paris)",
  needTank: "Tanks",
  needHeal: "Soigneurs",
  needDps: "DPS",
  notes: "Notes",
};

describe("RaidFields", () => {
  it("préremplit les champs avec le raid édité, en heure de Paris", () => {
    render(
      <form>
        <RaidFields
          labels={labels}
          raid={{
            instanceSlug: "hyjal-summit",
            startsAt: new Date("2030-07-01T19:00:00.000Z"),
            needTank: 2,
            needHeal: 5,
            needDps: 13,
            notes: "Départ 20 h 45",
          }}
        />
      </form>,
    );
    expect(screen.getByLabelText("Raid")).toHaveValue("hyjal-summit");
    expect(screen.getByLabelText("Date et heure (Paris)")).toHaveValue("2030-07-01T21:00");
    expect(screen.getByLabelText("Tanks")).toHaveValue(2);
    expect(screen.getByLabelText("Soigneurs")).toHaveValue(5);
    expect(screen.getByLabelText("DPS")).toHaveValue(13);
    expect(screen.getByLabelText("Notes")).toHaveValue("Départ 20 h 45");
  });

  it("propose des valeurs vides pour un nouveau raid", () => {
    render(
      <form>
        <RaidFields labels={labels} />
      </form>,
    );
    expect(screen.getByLabelText("Date et heure (Paris)")).toHaveValue("");
    expect(screen.getByLabelText("DPS")).toHaveValue(0);
    expect(screen.getByLabelText("Notes")).toHaveValue("");
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });
});
