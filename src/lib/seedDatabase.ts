import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { DEMO_MENU_ITEMS, DEMO_TABLES, RESTAURANT_INFO } from '../data/demoData';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const RESTAURANT_DOC_ID = 'ember-saffron';

export interface SeedSummary {
  alreadySeeded: boolean;
  restaurantCount: number;
  tableCount: number;
  menuCount: number;
  ingredientCount: number;
}

/**
 * Checks whether the sentinel restaurant document already exists in Firestore.
 */
export async function checkSeedStatus(): Promise<boolean> {
  const path = `restaurants/${RESTAURANT_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, 'restaurants', RESTAURANT_DOC_ID));
    return snap.exists() && snap.data()?.seeded === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Explicit user-triggered one-time seed for Phase 2.
 * Guards against duplicate seeding via sentinel doc `restaurants/ember-saffron`.
 */
export async function seedInitialRestaurantData(): Promise<SeedSummary> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google first to initialize the database.');
  }

  const already = await checkSeedStatus();
  if (already) {
    const counts = await fetchSeededCounts();
    return { ...counts, alreadySeeded: true };
  }

  const batch = writeBatch(db);

  // 1. Ensure current authenticated user exists as OWNER in /users and /admins
  batch.set(doc(db, 'admins', user.uid), {
    uid: user.uid,
    grantedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', user.uid), {
    uid: user.uid,
    name: user.displayName || 'Restaurant Owner',
    email: user.email || '',
    role: 'OWNER',
    branchName: RESTAURANT_INFO.branch,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 2. Restaurant configuration sentinel document
  batch.set(doc(db, 'restaurants', RESTAURANT_DOC_ID), {
    name: RESTAURANT_INFO.name,
    branch: RESTAURANT_INFO.branch,
    address: RESTAURANT_INFO.address,
    phone: RESTAURANT_INFO.phone,
    ntn: RESTAURANT_INFO.ntn,
    currency: 'PKR',
    taxPercent: RESTAURANT_INFO.taxPercent,
    serviceChargePercent: RESTAURANT_INFO.serviceChargePercent,
    seeded: true,
    ownerUid: user.uid,
    updatedAt: serverTimestamp(),
  });

  // 3. Seed core tables (12 tables)
  for (const tbl of DEMO_TABLES) {
    const payload: Record<string, unknown> = {
      number: tbl.number,
      area: tbl.area,
      capacity: tbl.capacity,
      guestCount: tbl.guestCount,
      status: tbl.status,
      updatedAt: serverTimestamp(),
    };
    if (tbl.assignedWaiter) payload.assignedWaiter = tbl.assignedWaiter;
    if (tbl.activeOrderId) payload.activeOrderId = tbl.activeOrderId;
    if (tbl.seatedAt) payload.seatedAt = tbl.seatedAt;

    batch.set(doc(db, 'tables', tbl.id), payload);
  }

  // 4. Seed menu items (11 items)
  for (const item of DEMO_MENU_ITEMS) {
    const payload: Record<string, unknown> = {
      name: item.name,
      category: item.category,
      station: item.station,
      priceRs: item.priceRs,
      description: item.description,
      available: item.available,
      prepMinutes: item.prepMinutes,
      updatedAt: serverTimestamp(),
    };
    if (item.imageUrl) payload.imageUrl = item.imageUrl;

    batch.set(doc(db, 'menuItems', item.id), payload);
  }

  // 5. Seed initial ingredients
  const seedIngredients = [
    {
      id: 'ing-1',
      name: 'Mutton Karahi Cut',
      unit: 'kg',
      currentStock: 4.5,
      reorderLevel: 8.0,
      unitCostRs: 2150,
      supplierName: 'Lahore Prime Meats',
    },
    {
      id: 'ing-2',
      name: 'Kashmiri Saffron',
      unit: 'g',
      currentStock: 35,
      reorderLevel: 100,
      unitCostRs: 950,
      supplierName: 'Aroma Spices Co.',
    },
    {
      id: 'ing-3',
      name: 'Aged Cheddar Slices',
      unit: 'kg',
      currentStock: 1.8,
      reorderLevel: 4.0,
      unitCostRs: 1850,
      supplierName: 'DairyCraft PK',
    },
    {
      id: 'ing-4',
      name: 'Sindhri Mango Pulp',
      unit: 'L',
      currentStock: 6.0,
      reorderLevel: 12.0,
      unitCostRs: 420,
      supplierName: 'Multan Orchards',
    },
  ];

  for (const ing of seedIngredients) {
    batch.set(doc(db, 'ingredients', ing.id), {
      name: ing.name,
      unit: ing.unit,
      currentStock: ing.currentStock,
      reorderLevel: ing.reorderLevel,
      unitCostRs: ing.unitCostRs,
      supplierName: ing.supplierName,
      updatedAt: serverTimestamp(),
    });
  }

  // 6. Initial audit log entry
  batch.set(doc(db, 'auditLogs', 'seed-init-001'), {
    action: 'SEED_DATABASE',
    entityType: 'Restaurant',
    entityId: RESTAURANT_DOC_ID,
    actorUid: user.uid,
    actorName: user.displayName || user.email || 'Owner',
    details: 'Initialized Ember & Saffron Kitchen tables, menu catalog, and ingredients.',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch/seed');
  }

  const counts = await fetchSeededCounts();
  return { ...counts, alreadySeeded: false };
}

export async function fetchSeededCounts(): Promise<Omit<SeedSummary, 'alreadySeeded'>> {
  try {
    const [restSnap, tblSnap, menuSnap, ingSnap] = await Promise.all([
      getDocs(query(collection(db, 'restaurants'), limit(10))),
      getDocs(query(collection(db, 'tables'), limit(50))),
      getDocs(query(collection(db, 'menuItems'), limit(50))),
      getDocs(query(collection(db, 'ingredients'), limit(50))),
    ]);

    return {
      restaurantCount: restSnap.size,
      tableCount: tblSnap.size,
      menuCount: menuSnap.size,
      ingredientCount: ingSnap.size,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'seed-counts');
  }
}

export async function loadPersistedSnapshotFromFirestore() {
  if (!auth.currentUser) return null;
  try {
    const [tblSnap, menuSnap] = await Promise.all([
      getDocs(query(collection(db, 'tables'), limit(50))),
      getDocs(query(collection(db, 'menuItems'), limit(50))),
    ]);
    return {
      tables: tblSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      menuItems: menuSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tables|menuItems');
  }
}
