# DELTA-P10W adit-firdaus__sheet

Commit A unchanged. P10W uses the existing Commit B adaptation; only the rows below are new for this page.

| property          | upstream / prior | P10W                                                                           | reason                                                    |
| ----------------- | ---------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------- |
| presentation      | bottom sheet     | side drawer (`side=end`) at >= 768 px, bottom sheet with drag-to-dismiss below | issue form needs room; mobile keeps native sheet          |
| scrim click       | dismiss          | `closeOnScrimClick={false}`                                                    | a half-typed payment plan must not be lost by a stray tap |
| direction         | inherited        | `dir` passed on the panel                                                      | RTL parity                                                |
| sticky action row | none             | actions row sticks to the bottom of the scroll body                            | issue/close stay reachable on 320 px                      |
