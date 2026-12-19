# Tuition Attendance

শুধু নিজের জন্য simple MERN app — কোন student-কে কোন মাসে কতদিন পড়ালে, সেটা calendar-এ হিসাব রাখার জন্য।
Student/guardian-এর কোনো access নেই, registration নেই, multi-user নেই। শুধু তোমার password দিয়ে login।

## কী কী আছে

- **Student entry:** নাম, class, subject, পড়ানোর সময়, **মাসে মোট কতদিন পড়াও**, মাসিক বেতন, guardian-এর phone, ঠিকানা/এলাকা। (কোন কোন বারে পড়াও বা শুরুর তারিখ জিজ্ঞেস করে না।)
- **Dashboard calendar:** প্রতিটা তারিখের নিচে **×N** = ওইদিন কয়জনকে পড়িয়েছো। তারিখে tap করলে নিচে সব student-এর নাম আসে, সেখান থেকে সরাসরি Present / Absent / Note দেওয়া যায়।
- **Student-এর নিজের calendar:** নামে click করলেই আসে। আগের তারিখেও attendance দেওয়া যায়।
  - একবার tap = **Present** (সবুজ)
  - পরে আবার tap = **Absent** (লাল)
  - আবার tap = mark মুছে যাবে
  - টানা **double-tap** = Note লেখার box (যেমন: “গিয়েছিলাম, কিন্তু আজ পড়েনি”) — তারিখ **orange**, পড়ানোর দিন হিসেবে count হবে, কারণটা লেখা থাকবে
  - Orange তারিখে একবার tap করলে note-টা দেখা/edit/delete করা যাবে
- **Monthly summary:** প্রতি student-এর present / absent / note দিন, মোট পড়ানো দিন বনাম মাসের target (যেমন 9/12)।
- **বেতন ও payment:** মাস অনুযায়ী payment যোগ করা, কত পেয়েছো আর কত বাকি দেখা।
- **Archive/edit:** student পড়া ছেড়ে দিলে archive করে রাখা যায় (history থাকে), চাইলে delete-ও করা যায়।
- **Report:** একজনের বা সবার মাসের report Bangla text হিসেবে copy করা, CSV download করা।
- **PWA:** phone-এর home screen-এ app-এর মতো install করা যায়।

## Local-এ চালানো

আগে [MongoDB Atlas](https://www.mongodb.com/atlas)-এ একটা free cluster বানিয়ে connection string নাও
(অথবা নিজের machine-এ MongoDB থাকলে সেটার URI ব্যবহার করো)।

```bash
cp .env.example .env   # তারপর .env-তে নিজের মান বসাও
npm install
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000

### Environment variables (`.env`)

| Variable | কী |
|---|---|
| `PORT` | Server port (default 5000) |
| `MONGO_URI` | MongoDB connection string |
| `ADMIN_PASSWORD` | তোমার login password |
| `JWT_SECRET` | লম্বা random secret |
| `NODE_ENV` | `development` বা `production` |

> ⚠️ `ADMIN_PASSWORD` set না করলে local dev-এ password হবে **`admin123`** (console-এ warning আসবে)।
> Deploy করার আগে অবশ্যই `.env`/hosting-এর environment-এ নিজের password আর `JWT_SECRET` বসাবে।
> Production-এ (`NODE_ENV=production`) এগুলো না থাকলে server চালুই হবে না।

## Deploy (একটাই service + MongoDB Atlas)

Express server-ই built React app serve করে, তাই frontend/backend আলাদা deploy করতে হয় না।

1. MongoDB Atlas-এ cluster বানাও, database user তৈরি করো, Network Access-এ তোমার hosting-এর IP (বা সহজের জন্য `0.0.0.0/0`) allow করো, connection string কপি করো।
2. Render / Railway / নিজের VPS-এ এই repo/project থেকে একটা Node service বানাও:
   - **Build command:** `npm install && npm run build`
   - **Start command:** `npm start`
3. Environment variables বসাও: `MONGO_URI`, `ADMIN_PASSWORD`, `JWT_SECRET`, `NODE_ENV=production` (`PORT` বেশিরভাগ hosting নিজেই দেয়)।
4. Deploy হলে ওই URL খুলে password দিয়ে login করো। Phone-এ browser menu থেকে “Add to Home screen / Install app” দিলে app-এর মতো install হয়ে যাবে।

## Project structure

```
tuition-attendance-app/
├── server/index.js      # Express API + MongoDB models + production-এ React serve
├── client/              # React (Vite) frontend
│   ├── src/App.jsx      # Dashboard, student calendar, summary, payment UI
│   ├── src/api.js       # API calls
│   └── public/          # PWA manifest, service worker, icons
├── .env.example
└── package.json         # dev / build / start scripts
```

## API (সংক্ষেপে)

সব API-তেই login token লাগে (`Authorization: Bearer <token>`), শুধু login আর health বাদে।

- `POST /api/auth/login` — `{ password }`
- `GET/POST /api/students`, `PUT /api/students/:id`, `PATCH /api/students/:id/archive`, `DELETE /api/students/:id`
- `GET /api/attendance?month=YYYY-MM`, `PUT /api/attendance` — `{ studentId, date, status, note }`, `DELETE /api/attendance/:studentId/:date`
- `GET /api/summary?month=YYYY-MM`
- `GET/POST /api/payments`, `DELETE /api/payments/:id`

Attendance-এর date `YYYY-MM-DD` string হিসেবে থাকে (তোমার local তারিখ), তাই timezone-এর কারণে দিন এদিক-ওদিক হয় না।
