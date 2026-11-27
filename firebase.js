console.log("🔥 firebase.js loaded");
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-app.js";

import {
    getFirestore,
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    setDoc,
    runTransaction,
    writeBatch,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDGc7HXLHF0xsMkhJMKPsz3D2HiO_Y3j6c",
  authDomain: "master-bus-gudang.firebaseapp.com",
  projectId: "master-bus-gudang",
  storageBucket: "master-bus-gudang.firebasestorage.app",
  messagingSenderId: "891795449877",
  appId: "1:891795449877:web:f7f9de2ecf440face8c61c"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

window.db = db;
window.collection = collection;
window.doc = doc;
window.getDoc = getDoc;
window.getDocs = getDocs;
window.addDoc = addDoc;
window.updateDoc = updateDoc;
window.deleteDoc = deleteDoc;
window.setDoc = setDoc;
window.runTransaction = runTransaction;
window.writeBatch = writeBatch;
window.serverTimestamp = serverTimestamp;

window.saveReportSchedule = async function(frequencyDays){
    if(frequencyDays !== 1 && frequencyDays !== 3) throw new Error("INVALID_REPORT_FREQUENCY");
    await setDoc(doc(db, "settings", "stock_report"), {
        frequencyDays,
        updatedAt: Date.now()
    }, {merge: true});
};

window.saveTrackedItemsSelection = async function(itemIds, tracked){
    if(itemIds.length > 499) throw new Error("TRACKING_SELECTION_TOO_LARGE");
    const batch = writeBatch(db);
    itemIds.forEach(itemId => {
        batch.update(doc(db, "master_barang", itemId), {pantau_stok: tracked});
    });
    await batch.commit();
};

window.saveStockReport = async function(reportId, metadata, counts){
    const reportRef = doc(db, "laporan_stok", reportId);
    const entries = Object.entries(counts);
    if(entries.length === 0) throw new Error("REPORT_EMPTY");
    if(entries.length > 499) throw new Error("REPORT_TOO_MANY_ITEMS");

    return runTransaction(db, async transaction => {
        const existingReport = await transaction.get(reportRef);
        if(existingReport.exists()) throw new Error("REPORT_EXISTS");

        const itemRefs = entries.map(([itemId]) => doc(db, "master_barang", itemId));
        const itemSnapshots = await Promise.all(itemRefs.map(ref => transaction.get(ref)));
        const snapshots = itemSnapshots.map((itemSnapshot, index) => {
            if(!itemSnapshot.exists()) throw new Error("REPORT_ITEM_MISSING");
            const item = itemSnapshot.data();
            if(item.pantau_stok !== true) throw new Error("REPORT_ITEM_NOT_MONITORED");

            const physicalCount = Number(entries[index][1]);
            if(!Number.isFinite(physicalCount) || physicalCount < 0) throw new Error("REPORT_INVALID_COUNT");

            const systemCount = Number(item.stok_berjalan ?? 0);
            if(!Number.isFinite(systemCount)) throw new Error("REPORT_INVALID_SYSTEM_STOCK");
            return {
                id: itemSnapshot.id,
                kode: item.kode,
                nama: item.nama,
                kategori: item.kategori || "",
                lokasi: item.lokasi || "",
                satuan: item.satuan || "",
                stok_sistem: systemCount,
                stok_fisik: physicalCount,
                selisih: physicalCount - systemCount,
                stok_minimum: Number(item.stok_minimum ?? item.stok_min ?? 0)
            };
        });

        itemRefs.forEach((ref, index) => {
            transaction.update(ref, {stok_berjalan: snapshots[index].stok_fisik});
        });

        const savedReport = {
            ...metadata,
            id: reportId,
            items: snapshots,
            createdAt: Date.now()
        };
        transaction.set(reportRef, savedReport);
        return savedReport;
    });
};

console.log("✅ Firebase Connected");

window.dispatchEvent(new Event("firebase-ready"));