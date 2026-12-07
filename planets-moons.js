// Mars's moons, Phobos and Deimos: fetched with Mars's data and not before (see /planets.js: needMoons) — nothing of
// them is in the game's opening, or in a visit that never turns to Mars.
//
// THEIR SHAPES are the real ones: a radius for each direction, a byte each, from
//   Phobos — Gaskell, R.W. (2020). Gaskell Phobos Shape Model V1.0. NASA Planetary Data System, Small Bodies Node
//            (from Viking Orbiter 1 and Phobos 2 images); here 96 x 49 radii;
//   Deimos — Thomas, P.C., et al. (2021). Small Body Optical Shape Models V1.0. NASA Planetary Data System, Small
//            Bodies Node (Thomas 1993, from Viking Orbiter images: a radius every 5 degrees); here 72 x 37.
// Rows south to north, columns from the middle of the face turned to Mars eastward.
//
// THEIR SIZES are in true proportion to Mars (BIG: how many times that they are drawn): Phobos is 27 km long, which
// by Mars's 48.8 units is 0.39 of a unit — the ship is 0.2 wide.
//
// THEIR TRACKS are circles round Mars in the plane of its equator, each gone round in its true share of a Mars day
// (Phobos 0.311 of one: it rises in the west and sets in the east, twice a day and more; Deimos 1.23) at the speed
// honest gravity gives — which, round this pocket Mars as round the pocket Earth, is at half the true distance in
// radii: Phobos 1.38 Mars radii out, Deimos 3.45. So a ship beside one, its engines off, is in orbit round Mars with
// it. Each keeps one face to Mars. To the flight model each is a world like the other planets (/planets.js), with next
// no pull (truly under a thousandth of Mars's at its surface, and less than Mars's own tide across it: nothing can
// orbit one): "arrived" is at rest beside it (up), and inside its small sphere (reach) the ship is carried along with it.
window.planetsMoons = function (K) {
  "use strict";
  const { len, dot, clamp, sstep, head, frame, mars, compile, lamp } = K;
  const RAD = Math.PI / 180, BIG = 1, KM = mars.R / 3389.5;        // (KM: units to a kilometre, at Mars)
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // days: its round, in Mars days. at: where on its track it is at time 0, degrees round from under the sun. g: its
  // pull at its surface, of Mars's. tint: its rock (both are among the darkest things the sun lights). wide: how much
  // wider its small sphere is than Phobos's (Deimos goes where Mars's own pull has all but faded out of the flight
  // model, so a ship that strays from beside it is soon left behind: it is given more room. Nothing is parked near it).
  const SPEC = [
    { name: "phobos", days: 0.31084, at: 240, g: 0.00153, tint: [0.175, 0.153, 0.136], shape: { w: 96, h: 49, lo: 8.1159, hi: 13.8976, mean: 11.1201, b64: "BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgHBwcHBwYGBgYFBQUFBAQEBAMDAwMCAgIBAQEBAAAAAAAAAAAAAAEBAQICAgMDBAQFBgYHCAgJCgoLCwwMDQ0ODg4ODg4ODg4ODg4ODQ0NDQwMDAsLCwoKCgkJCQgICwsKCgoKCgoKCgoKCgoKCgoKCgoKCQkIBwcGBQUEBAMCAgEBAQEBAQECAgMEBQYHCAkLDA4QERMUFhcZGhscHB0dHRwcGxoaGRgXFhYVFBMTEhIRERAQDw4ODQwMDAsLCwoKCgkJCQoKCgsMDA0ODg8QEBAQEBAPDw4ODQwKCQgIBwcHBwgICAgJCQoLDA0PEBIVFxodICIlJykqKysqKSgnJSQiIR8eHBsaGRcWFRQTEhEQDw8ODg4NDQwMDAsLCwsLCgoKCgoLCwsLDA0OEBETFRYXFxcXFxcXFxYVFRQUFBQVFRYWFhYXFxgYGRsdHyImKSwwMzY3NzY1NDMxMC4tKyknJiQjIR8eHBoYFxYUExIREA8ODQwMCwsLCwwMDg4ODg4ODg4ODg0NDQ4PERMVFxocHR4fICIkJScnKCgoKSkqKisrKioqKywuLzI0Nzo+QUNFRENBPz06ODc1MzIxMC8uLSspJyUjIiEfHRsZFxYUEhEQDg0NDAwMDQ0OExQVFRUVFBQTExMSEhITExUWGBseISQnKzA1OTw+QEFDREVGR0dHR0ZHR0lLTU9RU1RWVlVTUU1KR0RBPjw6OTc2NjU0MzEvLCooJiUjIiAeHBkXFRMREA8ODg4PDxARGhweHx8eHRsaGhkYFxcXFxgYGRseISUpLjU8QkhLT1RbYGRmZ2hnZ2ZmZmZmZmVkY2JhYWFgXlxYVFBMSENAPTs7Ojk3NTMxLisoJiUlJiYkIR4bGRYUExIRERITFBYYJyosLSwqKCYkIiEeHRsbHB0eHyAiJCgsMTc+RUxSWF5jaG50en5+fn5+fXt4dXJvbm5ubm5ubm1pZWBZUUxIQ0A/Pz06ODQvKigoKCgoJyYlIyAdGxkZGBgZGhwcHSElPT9APz47ODUxLisnJSMiISIjJCUnKS0xNz1DSVBWXWJmaW92fIGEiI2OjoyJhYJ/fXt6eXh5fHx5dG5kXFhTTkpIRUE9OTUwLCssLCspKCYlIyIgHyAhISMmKi8xMzc6VldXVFFOS0dCPjgzLy0rKCUkJSovNDg9QkhMUFZcYmdqbnR6f4SIi4+TmZyZlZKNiYaEg4SHiISCgX12cGhgWVVQS0U/ODU1NDIvLSwqKCcnKCkqLTAyNDU5QEZLTlFTcHNybGZiYFtVT0hAOjc2Mi0rLTM7QkdLUVdaW15iZ21yd3x/goeLjI+Wn6Sgnp2ZlZCPj5CRjouLjYyHf3VrYlxVT0hCPDk4NjQxLy4sKyssLjI4P0VKTU9UWmBjZ2xujpCNh4F7dW5oYlpRSURDQTw6PENLUVdcYWVoaWdnanB2fYGBg4mQkpadpKelpKOgnZyamZeUkpGVmZqXjYBzZ19XT0lDQD48OTYzMTExMjI1OUBJVF5laWxxd3t+hIaIpaCcmpeQhHt2c2xjWlNQT01LTVJXXGNna290dHBub3R6gYSBg4qRlpuip6qpqKahoKOdnZqXl5qfo6akmYx9bV9TSkVCQUA+Ozg2NDQ3OT5FTVZibnh/hYmPk5eZnaCjtKyop6SbjoJ+f3pya2RdWFVVWFxhZ21xdHd8f3x3dnd8goaEhIuQlZqip6mrqKahn6imoZybnaOprrGvpJaFc2FSR0FAQkRCPjw7Ojo9Q0xWYW57h5GYn6Omqaqusba5wbq4uLWpmYyGhYF7d3FqY15eYWZqb3R5e36DhoaBfn6Ch4iFhYqPk5ifo6aopqOlqK6sp6OjpquwtLazq52MeGRTSEJDRklGQkBAQUJHUFxodYCOm6SpsLa7vL6/u8DIyMjHxb+zo5iSjoeAfHhyamZmam9ycXl/gYaLj4+Jh4mLi4iFhYmMkZabn6Cko6Klq7KyrqmpqbC1t7SvqqGSfmhYTUlKTU9LRkNESExTXml3hJCfq7O4vsPGycrKyc3OzMvMysO3qqKalY6Ef314cm1rcHV6eH6Fio2Pk5WSkJGPiIKChIaIjZGXmpqen6GlrLOxsK+wsri7urOtqaKUg3BhV1RUUlFQTEpMUVdfaniEkJuquL/Fy8/S1NHQ1NbS0c/OysS8sqicmpWMhIGAend3e31/goOJkZSVlpWVlpKKgn6AgIGEiYqSmJaYmqCnrrGurrK6wMHCv7euqKCViHhrY19bVVNTUlFUWl9odYOMkZqovMjQ1dba3dfX29vX1dLOysO3rKOenpeSjYiEgH+ChIWIioyQl5udm5COk5CIgXt9fHyBh4mNlJSVmZ+osK2rrrfEzcvHwrmvqaKZj4F2bmhiWldaXFteYmdxfoiKjJGdtMne4+Hk4Nfb3NnY0tDNycGypJ6hoJmVkY2Ig4SJiYqPkpaVk5ifnpaRko2GgHx7eXuBhoqLkZWXmqCpsrOytsHR19POxryyq6WdlYp/d3JqY2BjZ2prbXF6hIiEgoiSp73d7uvq497a19nVzcrKy8OzpqKmpJ+cl5GMi4qOkZOXmJuXkI+UnaGcl4+GgH5+fXuBiIyOkZebnqWvuLy9xM/b0M/WzsK4sqyknJOIf3t3cG1vc3Z4e3+Ii4Z9dn2MnrHP6vLu5uPd2tjQx8XFyMW6sq6uqqeknZWRk4yGlJqdnZ2el4+SnaShnZOJgHyEhoWLkZOUl5ygp7G6wcbK0tvi1tTWzcO/vLWspZ2SiYSCfXt8f4GDiI6UkIR8c3mImKnB4fXz6OLe2dXJwr27v8K9uLO1saqloZmYmpOKkpmioqGinZmhqqqmo5mLg4SOk5OYm5udoaKjrLvFzNPa3uDj5N/XzcnHxL2zraWbko2Kh4aGhoiMk5qfk4N2cneDkaG74Pn16Nza1tHFw7mzs7m3tra3saeio56foJqXmJ2mp6WnpaOts6+tqZ2PiI+am52hoaOmp6qstMHM1+Lp5+Hg5Ojh19TQxr+3s6qhnJWRjoyLi42SmaKomIZ1cHV+j5685/336trW08zIwLiurre6uri1r6qnqKOipqSipKWpqaerrqysrqypq6CXlJylo6WnpKeqrLK4vcLK1+fs5+DW1+Xo39vSy7+3s66ooZmSj5CRk5WXnaavnop5dHqBjpy+7f/46NfSzsS+tbOtrbe8u7m3tbOxr6mqrKyqq6ysrKyurqmnpqShq6ijo6qsq6yppamusba6v7/G1OPm4d3X0tzg29rTybmysKymoJWNjpKUl5man6avoo9/dnuCjp3F7/ry5NXNy7+2sK6rrbK3uLe4srCwsK+tq62urq+vr6+rp6SjnpufqrCsra+tra6qrK+ztLW0tr3Dztfa3tzUz83Oz8/KwrauqKOel4+Jio+SlpiboKauq5mIfXyCj6fQ7e3j29DGw7awrKyrr7O2trSzraysqqmno6WtrrGysLCrop+dl5Sbp6uqqqqpqqqsrq+vqaiqr7a6xMfI0NDJwry6vL6+uK+nn5iRiYWBg4iMkZecoKSqraaYjYuQnr3e5t/SzsjAuq+ppKemqK6wr62trKunoqKfm5+pra2pq6mjnpuZk5SboaKioaCho6SloqCfmZicoaeutbO0u7y4saqprbOyrKack4uEfnx6fIGGi5GXm6CkpKmppKSquc7c2c7CvLizraaimpybnaOkpKOko6GfnJiWlpykpaOhoZ2YmJiXl5WLipWYl5aZm52cl5OQi4qPl5qepKepqaeloZydo6ainpqSh357eHd3eoGFh4mMkpubl5ykq7G1v8bGwbiuqKOfnZmWjpCQk5eXmJeXlpORkIyMj5WYlpWXl5OSkZKRkI2Ce4WLjpCQkpSRi4WDgYCGi4yOk5qenJeVlJOUl5eSjoyGe3RxcHF1eHt/gIOFiZGPio6VmqClqayrqKKblJKSkYyKgYSFh4mJiYeGhoOFhIOCgYaLiomKioqJiIiIiIOCgYB/gYWIiYeDfnl2dXd7fX1/hIuPkI2Jh4qLioiFg4F8c2xqa2toY2Job3Z8gIWHg4OGio6Qk5WUkY6LhoSGhYF9eXh4enx8fHt5d3Z5eHd0c3V8fn59fX9/fn5+fn58e3t7en1/gH13cm9vbm1ucHJ2e35+f399fHx9fX19fHp2b2hmZmJVTEpOV2Jsc3l9fHl7fn5+goOCgH9+e3p7e3p5bm5ub3FxbmtsbG1ubGxoZmhsb3FxcnV2dHR0dHJxcXR0dHZ4eHZxbGpqaWdna25ydXZ2eHl2dHN0dnd4d3ZybWdkY1pJPDk8RE5aZGtwcW9xdXR0cW1tcHRzcm9ubm5uY2RkY2RlY2FgYWJiYV9dXV9hY2Vnam5ubGxramloaWxubm9vbWtoZWRkZGRna25xcnR1eHp2dHJydHV0dHJvbGdkY1xOQjs6PkZQWF1hY2ZqbmtoXlZXX2ptaGNhYGFhWlxaWVhZWlpaXFxZVlNTVllZWlxgZGdmZGRjY2NiYmVmZmZlY2JgX2BhY2RnamxsbG5wcnR0dHJxcnJxcW9ta2hkY2JZUEpHR0pQVFVXWl5kamphVlBQWWRlXVZTUlRXUlRTUlFSVFVXWVdTUE1MT1NVVlZYW1xcXF1dXV1dXmBgYF5cW1xeX2BjZGRkYFxcXV5eYGJlaGpqa25vbm1raWZhX19fXVpXVVZVU1JTVVleYmNhW1ZXXWFdVU9LSUtOTU5NTE1OT1BSUUtGR0dISk5RUlJTVVhaWlpaWVlZWlxdXFpYWFlcXl5fX15bVVBPUFFRUVJVWFteYWZqbGtpZmNfXFlWVVRTUlFRUVBPT1FWWl1dW1pZWVhVUEtISElKSkhGRUZHSEpLTEpHRURER0lLTE1OUVRWV1dXV1dXVlZYWFdXV1dYWltbWlhVUE1LSUdFRUZIS05SV15laWpoZGBbVlBKREE/QENGSUtLS01RU1RUVFJRUFBQTktJSUlKQjw4ODw/QkRFRkZGRERERkhKS0tMTU5QUVJTVFVVVVRUU1NTU1RVVldXVVJPTElHRUJAQEBBQ0ZLUVlgZWZkYVxWT0dAOTY1NztAREZHSElKS0xMS0pKSktMTEpJSEdGPTs4ODk7PUBBQkNDRERFR0lLTExLS0xNTk9RUlNTU1JSUlJSU1NUVVZVUlBNSUZEQkA+PT0/QURJT1ZcX2FgXVlUTUU/Ojc2ODxARERERERFRkZGRURFRkdIR0ZFQ0FAPDs7Ojs7PT5AQUFCQ0RFRkdHSElJSktNTk9QUVJSU1NSUlJTUlJSU1RUUk9MSUZEQkA/Pz9BQ0ZKT1VZW1xaWFZTT0tIRUNDREZHSEdFREJCQUBAQEFCQ0RERENBQD49PT08Ozs7PD0+P0BCQkNERERERUZISUpLTE1OT1BRUlNUVVZWVlZWVVRTUU9NS0lHRURDRERGSEtPUlZYWVlXVlRTUVBPT05NTEtKSUhGRUNCQUBAQUFCQkJBQUBAPz8+PT09PDw8PT0+Pj9AQUFCQ0NERUZHSElLTE1OT1BRU1RWV1dYV1ZUUlBPTUxLS0tLS0tLS0xOT1JUVVdYWFhXVlVUU1FQT05MS0pJSEdGRURDQ0JBQUFAQEA/Pz4+PT09PT09PT09PT09Pj4/P0BAQUJDRUZISUtMTU9QUVJTU1RTU1JQT05MS0pJSUhJSktMTU9QUVJTVFVWV1dXV1ZWVFNSUVBOTUtKSEdGRUVEQ0NDQkJBQUFAQD8/Pj4+PT09QEA/Pz8/P0BAQEBBQUJDREVGR0lKTE1PUFFSU1RUVFRTUlJRUE9OTk1NTU1NTk5PUFBRUlJTU1NTUlJRUFBPTk1MS0pJSEdHRkVERERDQ0NDQ0NCQkJCQkJBQUFBQEBAR0dISEhISEhISUlKSkpLTExNTk5PUFFRUlNTVFRUVVVVVVVVVFRUVFNTU1NTUlJSUlJSUVFRUVBQUE9PTk5NTUxMS0tLSkpJSUlJSEhISEhHR0dHR0dHR0dHR0dHR0dHT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P" } },
    { name: "deimos", days: 1.23050, at: 60, g: 0.00081, wide: 1.6, tint: [0.205, 0.180, 0.152], shape: { w: 72, h: 37, lo: 3.5822, hi: 8.7068, mean: 6.2419, b64: "ExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTHh4dHRwaGhgWFBIRDw8ODQ0LCwsLCwsLCwsMCwsMDAwMDAwNDQ0ODg8PEBEREhITExQUFRUWFxcYGRkaGxscHBwdHR4eHh4eLS0sKyknJSIdGRQQDgwLCgkHBgYFBQUFBgYGBgYGBwcHBwcHCAcICQoMDQ4QEBESExQWFxkbHB0eICEiIyQmKCkrLC0uLi4uPz49Ozo3NTEsJh8ZFBAOCwoIBwYFBAQDAwIDAwMDBAQDBAQFBgYHCAgJCgsNDQ8RFBYYGx4hIyUnKSorLS4xNDY5Ozw8PT4+Tk9OTUtIR0M+OC8oIRsWEg4MCggHBgUEAgEBAgMDAwMDBAUHCAkKCgsNDg8ODxATFxoeIiYqLjAyNDU2Nzg6PkFER0hKS01NZWNiYWBdW1dRSkI6NCwjGxQPDQoJCAYEAgAAAgMDBAUFBwkLDA0OEBMUFhgWFxgbHSEmKzE2Oz0/QEJDREZHSk1RVllcYGNkd3d4d3ZzcGxmXVRLQjsxJxsTDwwLCQcFBAMDBAUHCgwPERMVFhgZHB4gIiEiIyUoKi80Oj9FSkxNTk9QUVNVWFtfY2Vpb3R1iIuMjoyKh4N9dGlfVEo8LiAVEQ4NCwkHBgcHCQsOExcbHyEkJicoKiwtLTE0Njk7PkNHS05SV1dWV1ZWVllcX2JnbHB1e4CFlpueoaCdmpaRiH1xZVdHNSQYEw8NDAsKCgwOEBQZICctMzY5Ojo5OTs9P0NITVFSVFhbXmBiYl9eX19eXWBkZ2lvcnh9hIuQnqOoq6uqpqGak4p/c2RRPSoeFhEPDw4OEBIWGiAnMDpDTFBTU1NPUVBRVVhcYGNiYWNkY2JiYmFiY2NjY2VnaGpvdXqBh4+WoaitsbKxraafmJGJgXBbRzMmGxQSExMVFxofJS43Q1Bea3J1dXNtbmtqbG5wcnFua2lpZ2VlZWVmZmVnaGlqampvdnyCipGZo6musrOyrqegmpSNg3dlUj4uIhsYGRsdICQqND9MXG1/j5icnZ2XkoyIhISCgH54c3BubGpqa2xtbWxsbW5vcHB1eX+FjJSbpauvsbKzraagmZONhXtuXUw7LiUjIyUnKy83RFFjdYugsry+vbqyrKOdl5SQi4aBfHh1c3FxcXJ0cW9vcXN1dnZ6f4OIj5eeqKyvr7Gyq6SdlY6JhH11Z1hKOzMvMDIzNzxGVWZ5j6jA093b1szEubCooJqVj4uGgX58enh4eXp7eHd3enx9f4CDhomNk5uirK+xrqyrp6CYj4eCf3x4bmRXTEVCQUJBRktYaHqOpL3V5/Hu5drIvrSro5uUkIuIhYOBgICAgIKDgYGBhIWFh4mMj5CSmJ+nsrKzraqoo52UiYF9eXd2cGljXFhXV1dXWV5reoyfssri9f/67+DNv7SropqUkI2KiIeGhoaHh4iKiouLjIyNkJOWmZmZn6SsuLa0rammoZqQhX13cnFwbWpoaGdpa2xtb3N9ipqotsrf8f768OPQwraso5yWko+NjIyMjY2Ojo+PkJKSk5SVmZ2hpKKhpamxvrm0rqmknpWLgHhwbGpqamlpbHB1en1/goaNmKOrs8DR4/Dx6uHQw7ivpp+alpOSkZKTlZaWlJOTk5SUlZeanqOnrK2tsLK4xb21sKqimpKHfXRtaWdnZ2dobXN6gYeLj5OZoqirrrbC0t/j4NnOxLqxqqOempeVlZeanJyal5SSkZGRk5acoaassra4ur3AyMO7s6qgl42DeXFrZ2ZlZGVnbHJ7g4qQlZqhqK2sq6+3w8/U0s7Jwrqyq6ahnpuamZuenpyYlJGOjIuLjZCVm6Krs7q/wsTHy8e+tKmelIl/dnBraGZkY2Rna3F7hIySmJ2kq6+uq6ywuMHFxMLCwLmxq6ekoqCenZ2enJiTjoqHhYSEhYiNk5ymsrzDxsjNx8S9sqackYd9dG9qaGdlZGVna3J7hI2TmZ+lq6+uq6mrsLO1s7O2t7KtqaempaSjoJ+empSOiYSBf319fYCEi5SfrLe+wMLEvr65r6SbkIV8dG5pZ2ZlZWZobXN8hY2Ump6ip6upqKalpqWlo6SmqKinpaSlpaWloZ6blpCJg398eXh3d3l9g4yWoqyztbi5ubm2r6WbkIZ+dm9qZ2ZmZ2lrcHV9hY2UmZydoKKhoJ6cmpiWlZaZnJ+goKCgoKCfnJiVkIuEf3p3dXNzc3V4f4aPmaOrr7O2trW0rqackoiAeXNtamhpam1wdXl/hYyRlZaWl5eXlZOQjouKiouPk5aZmpqamZiWk5CNiYWAe3dzcnFxcXR2fIKKk52lrLC0s7CuraWbkoqEfnhzcG5ucHJ2eXyAhIiMj4+Pjo6NioiFg4GAgYOHi4+SlJSTkpCNioiFgn98eHRycHBxcnR2e4CHkJmiqa6xrayqp6GZkYqGg397eHV0dXd5e31+gIOGiIiIh4aEgn99e3l5en2AhIiLjY6OjImFgn9+fHp4dXNxcHFydHZ3e4CGjpefpquuqKakoJuVjoqHhoWCgHx6eXp7enl5enx+gIGBgYB9e3l3dnV1dnh6foGEh4mJiIWBfXp4d3Z0c3JxcHFzdnd5fYGHjpWdo6epoZ+cmZWQjIiHhoaFg399fH16d3V0dHV2d3l6enl4dnVzc3Nzc3R1d3p9gIKEhIJ+end1dHNycXBwcHF0dnh7foKHjZSan6KjmpeUko+MiYaEhISDgoB+e3l2c3Fwb29vb3FydHRzcnFxcXFxcXBwcXJ0eHt+fn16d3VzcnFwcG9vcHFzdnl7foKHi5CVmZubkpCOi4mHhYSCgYCAf317eHVyb21sa2ppaWpsbm9vb25vb29vbmxramtsb3J1dnZ1dHNycXBvb29vcHFzdXd7foGEiIyPkpOTiYiHhYSCgYB/fn18e3p3dHFua2loZmRkZGVnaGpqamtra2tramhmZWVmaGttb3BxcXFxcG9vb29wcXFydHZ5fH6AgoWIioyKfn59fn19fHt6eXh3dnVzcG5raWdlZGFhYWJjZGVmZmZnZ2dnZmRjYmJjZWdoamxtbm9vb25ub29wcXJydHZ4ent8fn+AgH9+dnZ2d3d2dnV0c3JycXBubGtpZ2VkY2JhYmJiYmNjY2NkZGRkZGNiYmJjZGVnaGlqa2xtbW1tbm5vcHFxcnR2d3h3d3d3d3Z1cXFxcXBwb29ubm1sbGtqaWhnZmVkY2NjY2JiYmJiYmJiY2NjY2NjY2NkZGVmZ2hpaWpqamtrbGxtbW5vcHFycnJycXFycnFybW1sbGtra2pqaWloaGhnZ2ZmZWVlZGRkY2NjY2NjY2NjY2NjY2RkZGVlZmZmZ2dnZ2dnaGhoaWlpaWpqa2tsbGxsbGxtbW1tZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZm" } },
  ];
  const pole = norm(mars.spin).map(v => -v), day = 2 * Math.PI / len(mars.spin);    // Mars's north; and its day, seconds
  const P1 = norm([0, 1, 2].map(i => frame.toSun[i] - pole[i] * dot(frame.toSun, pole))), P2 = cross(P1, pole);   // (as /planets.js has Mars's own)
  let prog = null, idxBuf = null, idxN = 0;
  const N = 24, M = N + 1;
  const FACES = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]];
  const VS = "attribute vec3 a_p;\nuniform mat3 u_ax, u_cam; uniform vec3 u_c; uniform float u_big;\nvarying vec3 v_p;\n" + head
    + "void main(){ v_p = a_p; gl_Position = project((u_c + u_ax * a_p * u_big) * u_cam); }";
  // Its rock: the facets of its real shape, lit by the sun (u_l.x: how much of the sun Mars leaves it), and by Mars
  // on the side turned to Mars (u_l.y); u_l.z: how nearly it is a mere point in the view — then lit as a ball, and
  // brighter, as a star is drawn.
  const FS = "#extension GL_OES_standard_derivatives : enable\nprecision highp float;\nuniform vec3 u_sun, u_mars, u_tint; uniform vec4 u_l;\nvarying vec3 v_p;\n" + (lamp ? lamp.glsl : "vec3 lamp(vec3 P, vec3 n){ return vec3(0.0); }\n")
    + "float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n"
    + "float noise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);\n"
    + "  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }\n"
    + "void main(){\n"
    + "  vec3 r = normalize(v_p), n = normalize(cross(dFdx(v_p), dFdy(v_p)));\n"
    + "  if (dot(n, r) < 0.0) n = -n;\n"
    + "  n = normalize(mix(n, r, u_l.z));\n"
    + "  float grain = 0.86 + 0.28 * noise3(r * 9.0) * (1.0 - u_l.z);\n"
    + "  vec3 light = vec3(1.62, 1.54, 1.42) * pow(max(dot(n, u_sun), 0.0), 0.70) * u_l.x + vec3(0.80, 0.40, 0.22) * u_l.y * max(dot(n, u_mars), 0.0) + vec3(0.62, 0.42, 0.29) * u_l.w * (0.35 + 0.65 * max(dot(n, u_mars), 0.0)) + 0.004 + lamp(v_p, n);\n"
    + "  gl_FragColor = vec4(pow(mix(u_tint * grain, vec3(0.50, 0.46, 0.41), u_l.z) * light, vec3(0.4545)), 1.0);\n"
    + "}";
  function ready(gl){
    if (prog !== null) return prog;
    prog = false;
    if (!gl.getExtension("OES_standard_derivatives")) return prog;
    const vs = compile(gl, gl.VERTEX_SHADER, VS), fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return prog;
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a_p"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("planets-moons.js: " + gl.getProgramInfoLog(p)); return prog; }
    prog = { p, u: {} };
    for (const n of ["proj", "depth", "ax", "cam", "c", "big", "sun", "mars", "tint", "l", "lamp", "lampTo", "lampUp"]) prog.u[n] = gl.getUniformLocation(p, "u_" + n);
    const idx = new Uint16Array(6 * N * N * 6); let k = 0;
    for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = f * M * M + j * M + i, b = a + 1, c = a + M, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
    const was = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
    idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); idxN = idx.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, was);
    return prog;
  }
  const m3 = new Float32Array(9);
  return SPEC.map(S => {
    const H = S.shape, raw = atob(H.b64), px = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) px[i] = raw.charCodeAt(i);
    const unit = KM * BIG, lo = H.lo * unit, span = (H.hi - H.lo) * unit / 255, R = H.mean * unit;
    // How far from its centre its surface is, units, toward a place given in its own axes: x toward Mars, y north,
    // z against the way it goes (the shape's own axes are x toward Mars, y a quarter turn east, z north).
    const radius = p => {
      const l = Math.hypot(p[0], p[1], p[2]) || 1, v = (Math.asin(clamp(p[1] / l, -1, 1)) / Math.PI + 0.5) * (H.h - 1), j = Math.min(Math.floor(v), H.h - 2), fv = v - j;
      let u = Math.atan2(p[2], p[0]) / (2 * Math.PI); u = (u - Math.floor(u)) * H.w;
      const i = Math.floor(u) % H.w, i1 = (i + 1) % H.w, fu = u - Math.floor(u);
      return lo + span * ((px[j * H.w + i] * (1 - fu) + px[j * H.w + i1] * fu) * (1 - fv) + (px[(j + 1) * H.w + i] * (1 - fu) + px[(j + 1) * H.w + i1] * fu) * fv);
    };
    const T = S.days * day, n = 2 * Math.PI / T, a = Math.cbrt(mars.mu / (n * n)), g = S.g * mars.g, off = H.hi * unit + 0.85;   // (off: how far from its centre the autopilot comes to rest beside it — 0.85 over its highest ground: a unit, at its true size)
    let mesh = null;   // (T: its round, seconds; n: how fast it goes, rad/s; a: how far out honest gravity has that be)
    const b = {
      name: S.name, label: S.name.toUpperCase(), the: S.name.toUpperCase(), R, g, mu: 0, of: mars,   // (mu 0: its true pull, g, is under a thousandth of Mars's — left out of the flight model, so that a ship at rest beside it stays there)
       track: a, round: T,
      pos: [0, 0, 0], vel: [0, 0, 0], acc: [0, 0, 0], ax: [[1, 0, 0], pole, [0, 0, 1]], spin: pole.map(v => v * -n),
      top: H.hi * unit - R, sight: null, air: 0, fly: false, ball: true, deck: 0, kind: 0, solid: false, pieces: null, todo: 0, rise: 0, eye: [0, 0, 0],
      reach: [off + 0.3 + (S.wide || 0), off + 0.7 + (S.wide || 0)], fade: off + 0.5 + (S.wide || 0), hold: off + 0.4 + (S.wide || 0), up: off - R, clear: 1.2, cruise: null,   // (its small sphere: inside it the ship is carried along with it. Kept small: the autopilot's orbit round Mars reaches to within 2.8 of Phobos's centre. clear: how wide the autopilot's straight look ahead goes by it on its way elsewhere — it is ship.js's ring rule, in flyTo, that keeps the ship from a moon coming round at it)
       veiled: null, hid: null, vent: null, airAt: null,
      land: p => radius(p) - R,                           // (what the ship meets: its real shape. `solid` stays false: that is ship.js's word for a planet whose ground is built in chunks, which this has none of)
      program(){ return null; }, paint(){},
      move(t){
        mars.move(t);
        const th = S.at * RAD + n * t, c = Math.cos(th), s = Math.sin(th), X = b.ax[0], Z = b.ax[2];
        for (let i = 0; i < 3; i++) {
          const out = c * P1[i] + s * P2[i], on = c * P2[i] - s * P1[i];      // from Mars to it; and the way it goes
          b.pos[i] = mars.pos[i] + a * out; b.vel[i] = mars.vel[i] + a * n * on; b.acc[i] = mars.acc[i] - n * n * a * out;
          X[i] = -out; Z[i] = -on;                        // one face to Mars
        }
      },
      wake(){ if (mars.wake) mars.wake(); },
      // Drawn by itself (see /planets.js: draw): c, it from the eye; far, how far; pxPerRad, pixels to a radian there.
      self(gl, o, c, far, pxPerRad){
        const G = ready(gl);
        if (!G) return;
        if (!mesh) {
          const v = new Float32Array(6 * M * M * 3); let q = 0;
          for (let f = 0; f < 6; f++) { const [U, V, W] = FACES[f]; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
            const ta = Math.tan((i / N - 0.5) * Math.PI / 2), tb = Math.tan((j / N - 0.5) * Math.PI / 2), d = [0, 1, 2].map(k => U[k] * ta + V[k] * tb + W[k]), r = radius(d) / Math.hypot(d[0], d[1], d[2]);
            v[q++] = d[0] * r; v[q++] = d[1] * r; v[q++] = d[2] * r;
          } }
          mesh = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, mesh); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
        }
        const X = b.ax[0], Y = b.ax[1], Z = b.ax[2], inB = v => [dot(v, X), dot(v, Y), dot(v, Z)];
        const toS = [o.sun[0] - b.pos[0], o.sun[1] - b.pos[1], o.sun[2] - b.pos[2]], sd = len(toS), sB = inB(toS);
        const q = [b.pos[0] - mars.pos[0], b.pos[1] - mars.pos[1], b.pos[2] - mars.pos[2]], qd = len(q), mB = inB(q);
        const ms = [o.sun[0] - mars.pos[0], o.sun[1] - mars.pos[1], o.sun[2] - mars.pos[2]], md = len(ms), z = -dot(q, ms) / md, off = Math.sqrt(Math.max(qd * qd - z * z, 0)), w = Math.max(z, 0) * o.sunR / md + 0.2;
        const lit = z > 0 ? sstep(mars.R - w, mars.R + w, off) : 1;                      // Mars's shadow: all of the sun, or what its edge leaves of it
        const shine = 0.16 * (mars.R / qd) * (mars.R / qd) * (0.5 + 0.5 * dot(q, ms) / (qd * md));   // Mars's light on it: by how wide Mars is from it, and how much of Mars's day it sees
        const Rpx = pxPerRad * Math.asin(Math.min(1, R / Math.max(far, R))), least = 1.5 * o.size[1] / 800, big = Math.max(1, least / Math.max(Rpx, 1e-6)), small = sstep(1.2, 2.5, big);
        gl.useProgram(G.p);
        gl.uniform4f(G.u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(G.u.depth, o.depth[0], o.depth[1]); gl.uniformMatrix3fv(G.u.cam, false, o.cam);
        m3[0] = X[0]; m3[1] = X[1]; m3[2] = X[2]; m3[3] = Y[0]; m3[4] = Y[1]; m3[5] = Y[2]; m3[6] = Z[0]; m3[7] = Z[1]; m3[8] = Z[2];
        gl.uniformMatrix3fv(G.u.ax, false, m3); gl.uniform3f(G.u.c, c[0], c[1], c[2]); gl.uniform1f(G.u.big, big);
        gl.uniform3f(G.u.sun, sB[0] / sd, sB[1] / sd, sB[2] / sd); gl.uniform3f(G.u.mars, -mB[0] / qd, -mB[1] / qd, -mB[2] / qd);
        gl.uniform3f(G.u.tint, S.tint[0], S.tint[1], S.tint[2]); gl.uniform4f(G.u.l, lit, shine, small, 0.12 * (1 - lit));   // (…w: in Mars's shadow, the faint light round Mars's limb — brighter than life, so that the rock is seen)
        if (G.u.lamp) { if (lamp) lamp.tell(gl, G.u, b.pos, inB, R, 2); else gl.uniform4f(G.u.lamp, 0, 0, 0, 0); }   // (the ship's lamps, to a ship keeping station by it in Mars's shadow: see ship.js)
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
        gl.depthMask(far < 80); gl.disable(gl.BLEND);
        gl.drawElements(gl.TRIANGLES, idxN, gl.UNSIGNED_SHORT, 0);
        gl.enable(gl.BLEND);
      },
    };
    return b;                                           // (not put on its track here: that moves Mars with it, and the game's clock is not this file's to know — ship.js puts it there as it takes it in)
  });
};
