// Seed generator: 30 PG Rooms (3-sharing & 4-sharing) and 60 Members aligned across rooms

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan",
  "Shaurya", "Atharv", "Dhruv", "Kabir", "Ritvik", "Aarush", "Kian", "Darsh", "Veer", "Samarth",
  "Rohan", "Karthik", "Pranav", "Nikhil", "Rahul", "Siddharth", "Varun", "Akash", "Harsh", "Manish",
  "Ankit", "Gaurav", "Deepak", "Suresh", "Ramesh", "vikram", "Naveen", "Prashanth", "Tarun", "Yogesh",
  "Abhishek", "chirag", "Dev", "Eshan", "Farhan", "Gautam", "Himanshu", "Jatin", "Kunal", "Lakshya",
  "Mayank", "Neeraj", "Omkar", "Piyush", "Rajat", "Sachin", "Tushar", "Uday", "Vineet", "Yash"
];

const LAST_NAMES = [
  "Sharma", "Verma", "Reddy", "Nair", "Patel", "Kumar", "Singh", "Gowda", "Iyer", "Joshi",
  "Mehta", "Rao", "Das", "Chauhan", "Yadav", "Gupta", "Mishra", "Kulkarni", "Deshmukh", "Pillai"
];

// Deterministic layout of 30 rooms (10 per floor: 101-110, 201-210, 301-310)
// Capacities: 16 three-sharing rooms + 14 four-sharing rooms = 30 rooms (104 total beds)
// Occupancies:
//   - 8 completely free rooms (0 members)  -> 0
//   - 10 rooms with 2 members              -> 20
//   - 8 rooms with 3 members               -> 24
//   - 4 rooms with 4 members               -> 16
// Total = 30 rooms, 60 members!
const ROOM_BLUEPRINTS = [
  // Floor 1 (Rooms 101 - 110)
  { number: "101", floor: 1, capacity: 3, initialCount: 3, rentPerBed: 7500, type: "AC" },
  { number: "102", floor: 1, capacity: 4, initialCount: 4, rentPerBed: 6500, type: "Non-AC" },
  { number: "103", floor: 1, capacity: 3, initialCount: 2, rentPerBed: 7500, type: "AC" },
  { number: "104", floor: 1, capacity: 3, initialCount: 0, rentPerBed: 7000, type: "Non-AC" },
  { number: "105", floor: 1, capacity: 4, initialCount: 3, rentPerBed: 6500, type: "Non-AC" },
  { number: "106", floor: 1, capacity: 4, initialCount: 2, rentPerBed: 7000, type: "AC" },
  { number: "107", floor: 1, capacity: 3, initialCount: 3, rentPerBed: 7500, type: "AC" },
  { number: "108", floor: 1, capacity: 4, initialCount: 0, rentPerBed: 6500, type: "Non-AC" },
  { number: "109", floor: 1, capacity: 3, initialCount: 2, rentPerBed: 7000, type: "Non-AC" },
  { number: "110", floor: 1, capacity: 4, initialCount: 4, rentPerBed: 7000, type: "AC" },

  // Floor 2 (Rooms 201 - 210)
  { number: "201", floor: 2, capacity: 3, initialCount: 0, rentPerBed: 7000, type: "Non-AC" },
  { number: "202", floor: 2, capacity: 4, initialCount: 3, rentPerBed: 6500, type: "Non-AC" },
  { number: "203", floor: 2, capacity: 3, initialCount: 2, rentPerBed: 7500, type: "AC" },
  { number: "204", floor: 2, capacity: 4, initialCount: 4, rentPerBed: 6500, type: "Non-AC" },
  { number: "205", floor: 2, capacity: 3, initialCount: 3, rentPerBed: 7500, type: "AC" },
  { number: "206", floor: 2, capacity: 3, initialCount: 0, rentPerBed: 7000, type: "Non-AC" },
  { number: "207", floor: 2, capacity: 4, initialCount: 2, rentPerBed: 7000, type: "AC" },
  { number: "208", floor: 2, capacity: 3, initialCount: 2, rentPerBed: 7000, type: "Non-AC" },
  { number: "209", floor: 2, capacity: 4, initialCount: 0, rentPerBed: 6500, type: "Non-AC" },
  { number: "210", floor: 2, capacity: 3, initialCount: 3, rentPerBed: 7500, type: "AC" },

  // Floor 3 (Rooms 301 - 310)
  { number: "301", floor: 3, capacity: 4, initialCount: 2, rentPerBed: 6500, type: "Non-AC" },
  { number: "302", floor: 3, capacity: 3, initialCount: 0, rentPerBed: 7000, type: "Non-AC" },
  { number: "303", floor: 3, capacity: 4, initialCount: 4, rentPerBed: 7000, type: "AC" },
  { number: "304", floor: 3, capacity: 3, initialCount: 2, rentPerBed: 7500, type: "AC" },
  { number: "305", floor: 3, capacity: 4, initialCount: 3, rentPerBed: 6500, type: "Non-AC" },
  { number: "306", floor: 3, capacity: 3, initialCount: 3, rentPerBed: 7000, type: "Non-AC" },
  { number: "307", floor: 3, capacity: 4, initialCount: 0, rentPerBed: 6500, type: "Non-AC" },
  { number: "308", floor: 3, capacity: 3, initialCount: 2, rentPerBed: 7000, type: "Non-AC" },
  { number: "309", floor: 3, capacity: 4, initialCount: 2, rentPerBed: 7000, type: "AC" },
  { number: "310", floor: 3, capacity: 3, initialCount: 0, rentPerBed: 7500, type: "AC" }
];

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function generateInitialState() {
  const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM

  const rooms = ROOM_BLUEPRINTS.map((bp) => ({
    id: `room-${bp.number}`,
    number: bp.number,
    floor: bp.floor,
    capacity: bp.capacity, // 3 or 4 sharing
    rentPerBed: bp.rentPerBed,
    type: bp.type,
    notes: ""
  }));

  // 18 unpaid indices out of 60 members (42 Paid, 18 Yet to Pay)
  const unpaidSet = new Set([2, 5, 8, 11, 14, 17, 19, 23, 27, 31, 34, 38, 41, 45, 49, 52, 55, 58]);

  const members = [];
  let memberIdx = 0;

  for (const bp of ROOM_BLUEPRINTS) {
    for (let bed = 1; bed <= bp.initialCount; bed++) {
      const firstName = capitalize(FIRST_NAMES[memberIdx % FIRST_NAMES.length]);
      const lastName = LAST_NAMES[(memberIdx * 3 + bed) % LAST_NAMES.length];
      const phoneDigits = String(9845010100 + memberIdx * 137);
      const isUnpaid = unpaidSet.has(memberIdx);
      const paidDay = String(((memberIdx % 9) + 1)).padStart(2, "0");

      members.push({
        id: `mem-${memberIdx + 1}`,
        name: `${firstName} ${lastName}`,
        phone: `91${phoneDigits}`, // Country code + 10-digit Indian mobile number
        roomNumber: bp.number,
        bedNumber: bed,
        rentAmount: bp.rentPerBed,
        dueDay: 5,
        rentStatus: isUnpaid ? "unpaid" : "paid", // "paid" | "unpaid"
        paidDate: isUnpaid ? null : `${currentMonth}-${paidDay}`,
        paymentMethod: isUnpaid ? null : (memberIdx % 2 === 0 ? "UPI" : "Bank Transfer"),
        joinedDate: `2026-${String((memberIdx % 6) + 1).padStart(2, "0")}-01`,
        occupation: memberIdx % 3 === 0 ? "Software Engineer" : (memberIdx % 3 === 1 ? "Student" : "Analyst"),
        lastRemindedAt: null,
        reminderCount: 0
      });

      memberIdx++;
    }
  }

  return {
    pgProfile: {
      name: "Sunrise Comfort PG",
      address: "HSR Layout Sector 2, Bengaluru",
      ownerName: "PG Admin",
      ownerPhone: "919800000000",
      upiId: "sunrisepg@upi",
      billingMonth: currentMonth,
      dueDayOfMonth: 5
    },
    whatsappConfig: {
      mode: "wa_link", // "wa_link" (instant WhatsApp Web/App) | "cloud_api" (Meta WhatsApp Cloud API)
      defaultCountryCode: "91",
      template:
        "Hello {name} 👋,\n\nThis is a friendly reminder from *{pgName}* regarding your Room *{room}* monthly rent of *₹{amount}* for *{month}*.\n\nKindly complete the payment (UPI: {upiId}) at the earliest and share the screenshot. Ignore if already paid.\n\nThank you!",
      cloudApiPhoneNumberId: "",
      cloudApiAccessToken: ""
    },
    rooms,
    members,
    reminderLogs: []
  };
}
