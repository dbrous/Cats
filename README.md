# Yardage Book

A golf yardage and scoring app for iPhone and Android, built from one Expo (React Native) codebase.

## What it does

| Idea | Seen in | Here |
| --- | --- | --- |
| Front, middle and back yardages, hazards | 18Birdies, Hole19, The Grint | Live GPS, measured along your line of approach. Tap the map for layups. Satellite photo with the course outlines on top |
| Offline courses | Hole19 | Downloaded once from OpenStreetMap, or saved by walking the greens |
| Plays-like distance and club advice | SwingU | Wind, temperature and slope, with a club from your own bag |
| Shot tracking | Arccos | Tap "Ball is here" at each ball and the app measures the shot. No sensors |
| Side games | 18Birdies | Skins, Nassau and Stableford, with or without handicap shots |
| Handicap | The Grint | Unofficial estimate using the World Handicap System table |
| Defibrillator and CPR help | Motocaddy | Emergency screen with your position |
| Club distances | Arccos, SwingU | How far you hit each club, and gaps in the bag |

Not included: watch apps, 3D or AR views, and strokes gained.

## Run it

```sh
npm install
npm start          # scan the code with Expo Go, if it supports this SDK
npm test
npm run typecheck
```

Build an installable Android file, or an iPhone build, with a free Expo account:

```sh
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest build --profile production --platform ios   # needs an Apple Developer account
```

Change `com.yardagebook.app` in `app.json` to an identifier you own before you publish.

## Things to know

- Course quality depends on OpenStreetMap. Some courses have no holes drawn. Rating and slope are never on the map, so copy them from the scorecard.
- Turn on **Competition round** for rounds played under the Rules of Golf. Devices may give distance, but not elevation change or club advice [1].
- The handicap estimate uses 18-hole rounds, the short-record table [2] and a net double bogey cap. It leaves out the playing conditions adjustment, soft and hard caps, exceptional score reductions and 9-hole rounds.
- Plays-like wind uses 1% per mph into the wind and 0.5% downwind [3]. Temperature uses about 1% per 10 °F. Both are rules of thumb.
- CPR figures follow Resuscitation Council UK [4].
- Holes are read from `golf=hole` lines, drawn from tee to green [5]. Map data is from OpenStreetMap contributors under the ODbL.
- The free Open-Meteo service is for non-commercial use only [6]. A paid app needs a paid plan, and its own Overpass server.

- Photos and map data can disagree by 10 m or so, more on hills. **Fit** moves the photo on one hole to match the marks. It does not change yardages. **Green is here** does.
- Satellite photos are Esri World Imagery and need signal. Without it, the drawn hole shows instead. Esri does not allow tiles to be saved in bulk for offline use. Check Esri's terms before you publish the app, as you may need an ArcGIS account and key.
- Course searches use volunteer-run Overpass servers, which refuse apps that send no name and limit heavy use. Put your own contact address in `USER_AGENT` in `src/lib/osm.ts` before you share the app widely.

## Code

- `src/lib`: distances, clubs, scoring, handicap and course import. No interface code, covered by `tests`.
- `src/app`: screens. `src/ui`: shared parts. `src/store.tsx`: saving to the phone.

## References

[1] The R&A, "Distance measuring devices," *Players' Rule Finder*. Accessed: Dec. 31, 2026. [Online]. Available: https://www.randa.org/players-rule-finder/players-rule-finder/equipment/other-equipment/distance-measuring-devices

[2] United States Golf Association, "5.2a For fewer than 20 scores," *Rules of Handicapping*. Accessed: Dec. 31, 2026. [Online]. Available: https://www.usga.org/handicapping/roh/Content/rules/5%202a%20For%20Fewer%20Than%2020%20Scores.htm

[3] "Ride like the wind," *Colorado AvidGolfer*. Accessed: Dec. 31, 2026. [Online]. Available: https://coloradoavidgolfer.com/ride-like-the-wind/

[4] Resuscitation Council UK, "Adult basic life support guidelines," *2025 Resuscitation Guidelines*, 2025. Accessed: Dec. 31, 2026. [Online]. Available: https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/adult-basic-life-support-guidelines

[5] OpenStreetMap Wiki, "Tag:golf=hole." Accessed: Dec. 31, 2026. [Online]. Available: https://wiki.openstreetmap.org/wiki/Tag:golf=hole

[6] Open-Meteo, "Terms & privacy." Accessed: Dec. 31, 2026. [Online]. Available: https://open-meteo.com/en/terms
