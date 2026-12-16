define(function () {
    // Keep pixels on this device. The quest server receives subject IDs and, for wall-enabled sessions, a print digest.
    function open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('looperlands-photos', 1);
            request.onupgradeneeded = () => {
                const store = request.result.createObjectStore('photos', {keyPath: 'id', autoIncrement: true});
                store.createIndex('byOwner', ['owner', 'taken']);
            };
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
        });
    }

    async function transaction(mode, run) {
        const db = await open();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction('photos', mode);
                tx.onabort = () => reject(tx.error);
                const result = run(tx.objectStore('photos'));
                tx.oncomplete = () => resolve(result());
            });
        } finally {
            db.close();
        }
    }

    function owner(storage) {
        return JSON.stringify([storage.walletId, storage.nftId]);
    }

    async function save(storage, place, image) {
        const record = {owner: owner(storage), place, taken: Date.now(), image: await image};
        if (!record.image) throw new Error('Empty photo');
        return transaction('readwrite', store => {
            const request = store.add(record);
            return () => request.result;
        });
    }

    // A reply may arrive while another shot is encoding. Only label its own print.
    function label(id, subjects, print) {
        return transaction('readwrite', store => {
            const photo = store.get(id);
            photo.onsuccess = () => {
                if (photo.result) store.put({...photo.result, subjects, ...(print && {print})});
            };
            return () => undefined;
        });
    }

    function keys(storage) {
        const user = owner(storage);
        return transaction('readonly', store => {
            const request = store.index('byOwner').getAllKeys(IDBKeyRange.bound([user, 0], [user, Number.MAX_SAFE_INTEGER]));
            return () => request.result.reverse();
        });
    }

    function read(ids) {
        return transaction('readonly', store => {
            const requests = ids.map(id => store.get(id));
            return () => requests.map(request => request.result);
        });
    }

    async function prints(storage, book) {
        const ids = await keys(storage), matches = [], user = owner(storage);
        for (let i = 0; i < ids.length; i += 12) {
            for (const record of await read(ids.slice(i, i + 12))) {
                if (record?.owner === user && record.print?.book === book) {
                    matches.push({taken: record.taken, subjects: record.subjects, ...record.print});
                }
            }
        }
        return matches;
    }

    return {save, label, keys, read, prints};
});
