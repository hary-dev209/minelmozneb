/* Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„Ø§ØªØµØ§Ù„ Ø¨Ù€ Firebase. Ø§Ù„Ù„Ø¹Ø¨Ø© Ø¨ØªØ³ØªØ®Ø¯Ù… databaseURL Ø¨Ø³ (REST Ø¨Ø¯ÙˆÙ† Ù…ÙƒØªØ¨Ø§Øª)ØŒ
   ÙˆØ§Ù„Ø¨Ø§Ù‚ÙŠ Ù…Ø­ÙÙˆØ¸ Ù„Ù„Ù…Ø±Ø¬Ø¹. Ù„Ø§Ø²Ù… Ø§Ù„Ø±Ø§Ø¨Ø· ÙŠØ¨Ø¯Ø£ Ø¨Ù€ https ÙˆÙŠÙ†ØªÙ‡ÙŠ Ø¨Ù€ firebasedatabase.app */
const firebaseConfig = {
  apiKey: "AIzaSyBuAiDiBnNqqkf3lsweTa7lXcnEs8gYfr0",
  authDomain: "meen-el-mozneb.firebaseapp.com",
  databaseURL: "https://meen-el-mozneb-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "meen-el-mozneb",
  storageBucket: "meen-el-mozneb.firebasestorage.app",
  messagingSenderId: "920662652278",
  appId: "1:920662652278:web:c0100c2b069304cc37f657",
  measurementId: "G-GWN2ZCBJG2"
};
window.GAME_CONFIG = { databaseURL: firebaseConfig.databaseURL, apiKey: firebaseConfig.apiKey, firebaseConfig };

