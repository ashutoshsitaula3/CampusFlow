# Checking walking-time predictions on campus

CampusFlow measures elapsed time between two manual taps. The timer never records a GPS trace. This protocol tests the predicted duration of specific trips. It cannot establish the physical length or accessibility of a path.

## [30-walk field study](https://ashutoshsitaula3.github.io/CampusFlow/?view=study)

Use the Gettysburg College map, one device and a single browser tab. Select a route in **30-walk study**. This loads the endpoints and sets the prediction pace to 80 m/min. Walk at your natural pace. Aim for ten repetitions of each walk in the direction shown, spread across different days.

| From | To |
| --- | --- |
| Hanson Hall | Science Center |
| College Union Building | Pennsylvania Hall |
| Musselman Library | The Dining Center |

1. Pick a consistent entrance at each end. Check the route before leaving. Start at the first entrance with **Start walk timer**.
2. Walk normally. Put the phone away while walking. Include routine crossing waits. Follow posted restrictions and use safe pedestrian paths.
3. At the destination entrance, select **Finish walk**. Save the measurement if you followed the intended route. Discard wrong turns, unrelated stops or missed taps, and keep a separate count of excluded trials and reasons. Retain valid trips even if they differ greatly from the prediction.
4. Open **Timing accuracy**. With multiple paths recorded, select **Current path only** to compare identical sequences of graph nodes. Reversing direction or taking an alternative path creates a different group. Pace changes do not create separate groups.
5. Export CSV before clearing browser data. The export includes UTC start times and route identifiers. Share aggregate statistics publicly and keep raw travel records private.

## Study inclusion and privacy

Progress is calculated from the earliest ten retained measurements for each directed building pair at the study pace. Existing measurements count automatically. Alternative paths between the same endpoints count too. Use **Current path only** in Timing accuracy to inspect a single path. Removing an included trial promotes the next eligible measurement, if available.

**Export study summary** downloads per-route counts, targets, mean absolute errors, signed mean errors and counts within a minute, followed by the pooled results. Routes without observations have blank metrics. This file omits timestamps and individual journeys, but names the three routes. Use **Export CSV** in Timing accuracy only if you need the detailed records.

## Interpreting the summary

The timer snapshots the selected path, planned distance, pace and predicted seconds at departure. The route sign rounds up to whole minutes for planning. The timer rounds predictions to the nearest second and counts completed seconds using the device clock, which can change if the clock is adjusted. Returning to Route on the same map and browser restores a pending trial when local storage is available.

- **Mean absolute error** is the average size of the difference in seconds, ignoring direction.
- **Average difference** is the mean of actual minus predicted seconds. A positive result means the walks took longer than predicted.
- **Within one minute** counts differences of 60 seconds or less in either direction.

Report the number of saved trials, exclusions, distinct routes, pace setting and per-route results. If you adjust the pace after reviewing the measurements, evaluate it on fresh walks. A small sample from one walker cannot establish accuracy for other people or the whole campus.

Browser tests use a controlled clock. They exercise the feature and provide no field observations.

## Automatic comparison

After saving a walk, open **30-walk study → Download report** to generate a Markdown report locally. It contains route names and aggregate statistics. It omits timestamps and individual trips.

For each route with ten eligible measurements, the study sorts departures chronologically. It takes the median of actual minus predicted seconds from the first five walks and adds that offset to the original prediction on each of the next five walks, with a one-second minimum. It compares mean absolute errors on those same five later walks. Higher adjusted error means the correction made predictions worse. This exploratory check leaves routing and walking pace untouched.

For a starting reference, the default map at 80 m/min with all paths open gives the following estimates. These are computed predictions, not field observations.

| Walk | Model distance | Predicted time (min:sec) |
| --- | ---: | ---: |
| Hanson Hall → Science Center | 484.64 m | 6:03 |
| College Union Building → Pennsylvania Hall | 343.61 m | 4:18 |
| Musselman Library → The Dining Center | 333.18 m | 4:10 |
