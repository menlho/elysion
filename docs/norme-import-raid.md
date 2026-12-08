# Norme ELY1 : chaîne d'import de raid (addon → site)

Version de la norme : **ELY1** · 7 décembre 2026

Fichiers liés, remis au développeur de l'addon : `CONSIGNES-ADDON.md` (consignes pour la fonction d'export) et `ely1-reference.lua` (encodeur Lua de référence, qui reproduit les exemples du §5).

Implémentation sur le site : décodeur `src/lib/raids/import-string.ts`, rapprochement et application `src/server/raids/import.ts`, actions `src/app/[lang]/admin/raids/import-actions.ts`, exemples de test `tests/support/ely1.ts`.

Cette norme définit la chaîne que l'addon Forever Elysion génère et qu'un officier colle dans le panel admin du site, à la création d'un raid ou sur un raid existant. Elle fait foi pour les deux côtés : l'addon l'**écrit** exactement ainsi, le site la **lit** exactement ainsi. Toute évolution passe par une nouvelle version (`ELY2`) décidée ensemble ; le site continue de lire `ELY1`.

---

## 1. Vue d'ensemble

```
ELY1:<base64>
```

1. L'addon construit un **texte** (§3), ligne par ligne.
2. Il ajoute une ligne `sum` (somme de contrôle Adler-32 du texte, §4).
3. Il encode le tout en UTF-8 puis en **base64** (§2) et ajoute le préfixe `ELY1:`.

La chaîne ne contient donc que `E L Y 1 :` et l'alphabet base64. Elle survit au copier-coller, à Discord, aux éditeurs de texte, et ne contient jamais `|` (caractère d'échappement de WoW).

## 2. Enveloppe

| Élément        | Règle                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| Préfixe        | Exactement `ELY1:` (majuscules, deux-points).                                                             |
| Encodage       | Base64 standard RFC 4648 : `A–Z a–z 0–9 + /`, remplissage `=` obligatoire. Pas de variante URL (`-` `_`). |
| Contenu décodé | Texte UTF-8 valide, fins de ligne `\n` (LF) uniquement, dernière ligne terminée par `\n`.                 |
| Taille         | Chaîne complète ≤ **12 000** caractères ; texte décodé ≤ **8 192** octets.                                |

## 3. Texte décodé

Une ligne = un enregistrement. Les champs sont séparés par `;`. Le premier champ est le type d'enregistrement, en minuscules. Les lignes apparaissent **dans cet ordre** :

| Ordre | Enregistrement | Nombre                   | Champs                              |
| ----- | -------------- | ------------------------ | ----------------------------------- |
| 1     | `addon`        | 1 exactement             | `addon;<nom>;<version>`             |
| 2     | `raid`         | 1 exactement             | `raid;<instance>;<début>;<taille>`  |
| 3     | `need`         | 0 ou 1                   | `need;<tanks>;<heals>;<dps>`        |
| 4     | `note`         | 0 ou 1                   | `note;<texte>`                      |
| 5     | `s`            | 0 à `<taille>`           | `s;<case>;<CLASSE>;<rôle>;<joueur>` |
| 6     | `sum`          | 1 exactement, en dernier | `sum;<adler32>`                     |

### 3.1 Champs

| Champ                   | Format                                                              | Exemple            |
| ----------------------- | ------------------------------------------------------------------- | ------------------ |
| `nom`                   | `ForeverElysion`                                                    | `ForeverElysion`   |
| `version`               | `X.Y.Z`, chiffres seulement                                         | `0.11.0`           |
| `instance`              | Slug du site, voir §3.2                                             | `onyxias-lair`     |
| `début`                 | Heure de Paris, `AAAA-MM-JJTHH:MM` (24 h, zéros à gauche)           | `2026-12-09T21:00` |
| `taille`                | `10`, `20` ou `40`, égale à la taille de l'instance                 | `40`               |
| `tanks`, `heals`, `dps` | Entiers 0 à 40, somme ≤ `taille`                                    | `2;8;30`           |
| `texte`                 | Texte libre échappé (§3.3), ≤ 500 caractères une fois déséchappé    | `Pull à 21h15`     |
| `case`                  | Entier 1 à `taille`. Groupe = `ceil(case / 5)`                      | `6` (groupe 2)     |
| `CLASSE`                | `WARRIOR PALADIN HUNTER ROGUE PRIEST SHAMAN MAGE WARLOCK DRUID`     | `PRIEST`           |
| `rôle`                  | `T` (tank), `H` (heal) ou `D` (dps), permis pour la classe (§3.2)   | `H`                |
| `joueur`                | `Nom-Surnom` échappé, ≤ 40 caractères ; **vide** = place à pourvoir | `Lumen-Doré`       |
| `adler32`               | 8 caractères hexadécimaux **minuscules**                            | `3b4d533a`         |

### 3.2 Référentiels

Instances (source : `src/lib/game/raids.ts` du site) :

| Slug           | Taille |
| -------------- | ------ |
| `barrow-deeps` | 10     |
| `hyjal-summit` | 20     |
| `onyxias-lair` | 40     |

Rôles permis par classe (source : `src/lib/game/classes.ts`) :

| Classe  | Rôles   |
| ------- | ------- |
| WARRIOR | T, D    |
| PALADIN | T, H, D |
| HUNTER  | D       |
| ROGUE   | D       |
| PRIEST  | H, D    |
| SHAMAN  | H, D    |
| MAGE    | D       |
| WARLOCK | D       |
| DRUID   | T, H, D |

Une nouvelle instance ou un changement de rôle côté site sera annoncé ; l'addon met alors sa table à jour. Un slug inconnu est une erreur, pas un avertissement.

### 3.3 Échappement du texte libre

S'applique à `texte` et `joueur`. Avant d'écrire le champ, on remplace, **dans cet ordre** :

| Caractère           | Écrit    |
| ------------------- | -------- |
| `%`                 | `%25`    |
| `;`                 | `%3B`    |
| saut de ligne `\n`  | `%0A`    |
| retour chariot `\r` | supprimé |
| `\|`                | `%7C`    |

À la lecture, on fait l'inverse : `%3B` → `;`, `%0A` → `\n`, `%7C` → `|`, puis `%25` → `%`. Toute autre séquence `%XX` est une erreur. Les codes couleur WoW (`|cffxxxxxx`, `|r`) doivent être retirés par l'addon avant l'échappement.

### 3.4 Règles de cohérence

- Les cases `s` sont triées par numéro croissant et chaque numéro apparaît une fois.
- Un même joueur (comparaison §6.2) n'apparaît qu'une fois.
- Les cases absentes sont vides (non affichées dans la compo).
- `need` absent : le site compte les rôles des cases `s`.
- Aucun champ supplémentaire, aucune ligne vide, aucun espace autour des `;`.

## 4. Somme de contrôle

Adler-32 sur les **octets UTF-8** de toutes les lignes avant `sum`, fins de ligne `\n` comprises (donc jusqu'au `\n` qui termine la dernière ligne `s`, `note`, `need` ou `raid`).

```
a = 1, b = 0
pour chaque octet x : a = (a + x) mod 65521 ; b = (b + a) mod 65521
résultat = b * 65536 + a, écrit en 8 caractères hexadécimaux minuscules
```

Elle détecte un copier-coller tronqué ou modifié. Ce n'est **pas** une signature : n'importe qui peut fabriquer une chaîne valide. La sécurité repose sur le site (§6).

## 5. Exemples de référence (vecteurs de test)

Ces chaînes sont exactes. L'addon doit produire **les mêmes octets** à partir des mêmes données ; le site doit les décoder à l'identique. Elles serviront de tests des deux côtés.

### Exemple A : Onyxia, 40, avec besoins, note et 4 cases

Texte décodé :

```
addon;ForeverElysion;0.11.0
raid;onyxias-lair;2026-12-09T21:00;40
need;2;8;30
note;Pull à 21h15 %3B rendez-vous devant l'entrée%0AVocal ouvert dès 20h45
s;1;WARRIOR;T;Karaba-Lasorcière
s;2;PRIEST;H;Lumen-Doré
s;3;MAGE;D;
s;6;DRUID;H;Feuille-Dumatin
sum;3b4d533a
```

Chaîne :

```
ELY1:YWRkb247Rm9yZXZlckVseXNpb247MC4xMS4wCnJhaWQ7b255eGlhcy1sYWlyOzIwMjYtMTItMDlUMjE6MDA7NDAKbmVlZDsyOzg7MzAKbm90ZTtQdWxsIMOgIDIxaDE1ICUzQiByZW5kZXotdm91cyBkZXZhbnQgbCdlbnRyw6llJTBBVm9jYWwgb3V2ZXJ0IGTDqHMgMjBoNDUKczsxO1dBUlJJT1I7VDtLYXJhYmEtTGFzb3JjacOocmUKczsyO1BSSUVTVDtIO0x1bWVuLURvcsOpCnM7MztNQUdFO0Q7CnM7NjtEUlVJRDtIO0ZldWlsbGUtRHVtYXRpbgpzdW07M2I0ZDUzM2EK
```

Lecture attendue : Onyxia's Lair, mercredi 9 décembre 2026 à 21:00 (Paris), besoins 2/8/30, note sur deux lignes contenant un `;`, case 1 groupe 1 Karaba-Lasorcière guerrier tank, case 2 Lumen-Doré prêtre heal, case 3 place de mage dps à pourvoir, case 6 (groupe 2) Feuille-Dumatin druide heal.

### Exemple B : minimum valide

```
addon;ForeverElysion;0.11.0
raid;barrow-deeps;2026-12-12T20:30;10
sum;f2c91425
```

```
ELY1:YWRkb247Rm9yZXZlckVseXNpb247MC4xMS4wCnJhaWQ7YmFycm93LWRlZXBzOzIwMjYtMTItMTJUMjA6MzA7MTAKc3VtO2YyYzkxNDI1Cg==
```

## 6. Côté site : décodage et application

### 6.1 Décodage (fonction pure, `src/lib/raids/import-string.ts`)

Étapes, dans l'ordre. La première erreur arrête tout ; rien n'est écrit en base.

1. Retirer les espaces, tabulations et sauts de ligne **partout** dans la chaîne collée (un copier-coller peut la couper).
2. Vérifier la taille (≤ 12 000) puis le préfixe. `ELY` suivi d'un autre chiffre → erreur `version_inconnue` (« mets à jour l'addon ou le site »). Autre préfixe → `pas_une_chaine_elysion`.
3. Décoder le base64 en mode strict (alphabet, longueur multiple de 4, remplissage). Échec → `base64_invalide`.
4. Décoder l'UTF-8 en mode strict (`TextDecoder` avec `fatal: true`). Échec → `utf8_invalide`. Taille décodée ≤ 8 192 octets.
5. Vérifier que le texte finit par `\n`, découper en lignes, refuser une ligne vide.
6. Vérifier que la dernière ligne est `sum;…` et recalculer l'Adler-32 de tout ce qui la précède. Écart → `chaine_abimee` (« recopie la chaîne en entier »).
7. Lire chaque ligne selon §3 avec un schéma Zod par enregistrement : ordre, nombre, formats, bornes, référentiels, échappement, cohérence (§3.4). Le texte n'est **jamais** interprété comme du code ni du HTML.
8. Renvoyer un objet typé :

```ts
type RaidImport = {
  addon: { name: "ForeverElysion"; version: string };
  instanceSlug: string;
  startsAt: Date; // via parseGuildDateTime (heure de Paris)
  size: 10 | 20 | 40;
  needs: { tank: number; heal: number; dps: number }; // `need`, sinon compté sur les cases
  notes: string | null;
  slots: {
    index: number;
    group: number;
    classSlug: string;
    role: "tank" | "heal" | "dps";
    player: string | null;
  }[];
};
```

Chaque erreur porte un code, et le numéro de ligne quand il y en a un. Les messages affichés passent par `fr.json` et `en.json`.

### 6.2 Rapprochement des joueurs

- Un `joueur` est comparé au `name` + `surname` des personnages du site sous la forme `Nom-Surnom`, après normalisation Unicode NFC et passage en minuscules (`fr`). Les accents comptent.
- Un nom sans surnom n'est rapproché que s'il désigne un seul personnage de la guilde ; sinon il est marqué **ambigu**.
- Un `Nom-Surnom` dont le site ne connaît pas le surnom est rapproché d'un personnage du même nom enregistré sans surnom, s'il est le seul.
- Seuls comptent les personnages des membres actifs (rôle membre, officier ou admin ; ni en attente, ni exclus, ni bannis).
- Résultat par case : **reconnu** (membre actif, personnage trouvé), **classe différente** (le personnage existe mais n'est pas de cette classe), **inconnu**, **ambigu**, **place à pourvoir**.

### 6.3 Application dans le panel admin

- Réservé aux officiers et admins : rôle relu en base (`requireActionRole`), entrées validées par Zod, aucune donnée de la chaîne n'est exécutée ni rendue en HTML.
- Le panneau « Importer depuis l'addon » se trouve sur le Raid Planner (création, ou modification quand un raid est en cours d'édition) et sur la page de composition d'un raid (modification).
- **Aperçu** : coller, puis « Analyser ». L'aperçu montre le raid, la date, les besoins, la note, les cases en groupes de 5 avec leur statut de rapprochement et, pour un raid existant, les valeurs actuelles qui changent. Rien n'est enregistré à cette étape.
- **Validation** : la chaîne est relue et revalidée côté serveur, puis, en une seule transaction :
  - création du raid, ou mise à jour (besoins, note si la chaîne en porte une, instance et date sauf si l'officier coche « Garder le raid et la date du site ») ;
  - mise à jour des groupes (table `raid_slot`), **l'import étant prioritaire** : chaque case de la chaîne prend sa place exacte (joueur, classe, rôle) ; les joueurs déjà placés sur le site (inscrits « présent », joueurs ajoutés à la main) qui ne figurent pas dans la chaîne sont replacés dans les trous, d'abord dans une place à pourvoir de leur classe ;
  - inscription « présent » des joueurs **reconnus** (membre actif, personnage de la bonne classe, dans le roster de la taille du raid), avec le personnage de la case ; les autres inscriptions du raid ne changent pas ;
  - entrée `audit_log` `raid.import` (version de l'addon, nombre de cases par statut, joueurs inscrits).
- Un joueur **sans compte sur le site**, ambigu, d'une autre classe ou hors roster reste dans la composition comme place nommée, sans inscription ni compte créé.
- Avec « Garder le raid et la date du site », la taille de la chaîne doit égaler celle de l'instance du site, sinon erreur `import_size_mismatch`.
- La chaîne brute n'est pas stockée.
- Les groupes sont remplis à la fois par l'import et par les inscriptions du site : un inscrit « présent » sans case prend la première place libre (place à pourvoir de sa classe d'abord), un joueur passé en bench ou absent libère la sienne. Disposition calculée par `src/lib/raids/groups.ts`.
- Les groupes s'affichent sur la page du raid (prénom seul, mention « NI » pour un joueur sans compte). Les officiers les organisent depuis « Modifier » : déplacement, rôle par case, ajout d'un joueur sans compte, import. Un joueur reconnu renvoie vers son profil.

### 6.4 Tests du site

- Unitaires : exemples A et B, puis une chaîne par code d'erreur (préfixe, base64, UTF-8, somme, ordre, doublon, slug inconnu, taille incohérente, rôle interdit, échappement invalide, dépassements).
- Intégration (PostgreSQL) : création et mise à jour depuis une chaîne, rapprochement, audit.
- E2E : coller l'exemple A dans le panel, voir l'aperçu, valider, retrouver la compo sur la page du raid.

## 7. Décisions et questions ouvertes

- Décidé (7 décembre 2026) : les joueurs reconnus sont inscrits « présent » automatiquement ; la composition s'affiche en groupes de 5.
- Ouvert : la forme exacte du nom complet renvoyée par le jeu sous Forever (`Nom-Surnom` ?) est à confirmer par l'addon. Le site compare sans tenir compte de la casse, et traite espaces et tirets de la même façon.
