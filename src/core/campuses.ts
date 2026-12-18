export type Location = { lat: number; lon: number }
export type Site = {
  id: 'iit-delhi' | 'iit-bombay' | 'iit-kanpur' | 'iit-kharagpur'
  name: string
  city: string
  center: Location
  focus: [number, number]
  stops: [name: string, node: number][]
  example: [from: number, to: number, time: number]
}
export const campuses: Site[] = [
  {
    id: 'iit-delhi',
    name: 'IIT Delhi',
    city: 'New Delhi',
    center: { lat: 28.5455, lon: 77.193 },
    focus: [-78, -37],
    example: [1, 5, 905],
    stops: [
      ['Mittal Sports Complex', 10030780565],
      ['Central Library', 12899449263],
      ['Block 5', 10050537820],
      ['Academic Complex West', 4233524614],
      ['Admin Building', 10049751861],
      ['Lecture Hall Complex', 9867231161],
    ],
  },
  {
    id: 'iit-bombay',
    name: 'IIT Bombay',
    city: 'Mumbai',
    center: { lat: 19.1315, lon: 72.9169 },
    focus: [-70, 95],
    example: [4, 5, 890],
    stops: [
      ['Gulmohar', 13876419233],
      ['Central Library', 13950018985],
      ['Main Building', 13909880848],
      ['Aerospace Dept.', 13900333317],
      ['Computer Science', 13893409409],
      ['Lecture Hall 3', 13887491111],
    ],
  },
  {
    id: 'iit-kanpur',
    name: 'IIT Kanpur',
    city: 'Kanpur',
    center: { lat: 26.5123, lon: 80.2326 },
    focus: [42, 80],
    example: [0, 3, 640],
    stops: [
      ['Computer Centre', 1656958717],
      ['Faculty Building', 14281075513],
      ['Central Workshop', 9057980613],
      ['Western Labs', 14281075521],
      ['Nuclear Physics Lab', 14281072471],
      ['Lecture Hall 16', 14152556382],
    ],
  },
  {
    id: 'iit-kharagpur',
    name: 'IIT Kharagpur',
    city: 'Kharagpur',
    center: { lat: 22.318, lon: 87.31 },
    focus: [160, 153],
    example: [1, 5, 890],
    stops: [
      ['Architecture Dept.', 9457166971],
      ['Central Library', 1471100887],
      ['Main Building', 9457161187],
      ['Aerospace Dept.', 9457173389],
      ['Chemical Engineering', 11171041267],
      ['Mechanical Engineering', 11171041263],
    ],
  },
]
export function resolveCampus(search: string) {
  const id = new URLSearchParams(search).get('campus')
  return campuses.find((c) => c.id === id) ?? campuses[0]
}
