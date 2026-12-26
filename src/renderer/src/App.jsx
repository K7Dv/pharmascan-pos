import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
    ScanBarcode,
    Package,
    Upload,
    Settings,
    Volume2,
    VolumeX,
    Search,
    Plus,
    Edit3,
    Trash2,
    X,
    AlertTriangle,
    Clock,
    Download,
    RotateCcw,
    FileSpreadsheet,
    Menu,
    CheckCircle2,
    Layers,
    Sparkles,
    ChevronDown,
    ChevronUp,
    Keyboard,
    ShieldCheck,
    Box,
    Calendar,
    Tag,
    ArrowRight,
    Sliders,
    ShoppingBag,
} from 'lucide-react';
import {
    extractSpreadsheetCell,
    normalizeExcelDate,
    normalizeNumericValue,
    parseSpreadsheetBuffer,
} from './spreadsheetImport.js';

// ============================================================================
// 1. TRILINGUAL LOCALIZATION (EN | FR | AR with RTL support)
// ============================================================================
const I18N = {
    en: {
        appName: 'PharmaScan',
        counterBadge: 'Pharmacy Counter',
        navScan: 'Scan Counter',
        navInventory: 'Inventory',
        navImport: 'Supplier Import',
        navSettings: 'Settings & Backup',
        scannerConnected: 'USB Scanner Ready',
        scannerPaused: 'Scanner Paused',
        simDockToggle: 'Simulate Scan',
        simGs1Known: 'Known GS1 Medicine',
        simGs1NearExp: 'Expiring Soon Batch',
        simUnknown: 'Unknown Box (Quick-Add)',
        simEanPara: 'Parapharmacy EAN-13',
        simJsonQr: 'Supplier JSON QR',
        searchPlaceholder: 'Scan barcode, GS1 DataMatrix, QR, or press "/" to search...',
        shortcutSearch: 'Search',
        shortcutClear: 'Clear',
        shortcutEdit: 'Edit',
        emptyScanTitle: 'Counter Ready for Next Scan',
        emptyScanDesc: 'Point your 2D USB scanner at any medicine box, QR code, or barcode. No need to click the search bar first.',
        recentScans: 'Recent Scans',
        noRecentScans: 'No items scanned yet in this session.',
        customOverride: 'Custom Price',
        providerDefault: 'Provider Price',
        manualEntry: 'Manual Entry',
        sellingPrice: 'Selling Price',
        providerBase: 'Provider Base',
        stock: 'Total Stock',
        batchesFefo: 'FEFO Batches',
        scannedBatch: 'Scanned GS1 Batch',
        gtin: 'GTIN',
        lot: 'Lot',
        expiry: 'Expiry',
        serial: 'Serial',
        expired: 'Expired',
        nearExpiry: 'Expiring Soon',
        valid: 'Fresh',
        daysLeft: 'd left',
        daysAgo: 'd ago',
        lowStock: 'Low Stock',
        notes: 'Pharmacist Notes',
        noNotes: 'Click Edit to add dosage or storage notes...',
        editProduct: 'Edit Product',
        addBatchBtn: 'Add Batch',
        clearNext: 'Clear',
        addTag: '+ Tag',
        addProduct: 'Add Product',
        quickAddTitle: 'Unknown Code — Quick Add',
        quickAddSub: 'Tab through Name → Price → Tags → Qty and press Enter to save.',
        editProductTitle: 'Edit Product & Batches',
        productName: 'Product Name',
        brandForm: 'Brand / Form / Dosage',
        codeGtin: 'Code / GTIN',
        tagsComma: 'Tags (comma-separated)',
        initialStock: 'Initial Qty',
        saveProduct: 'Save Product',
        cancel: 'Cancel',
        confirmDelete: 'Confirm Deletion',
        resetToProvider: 'Reset to Provider',
        all: 'All Items',
        customPriceFilter: 'Custom Priced',
        nearExpiryFilter: 'Expiring < 90d',
        expiredFilter: 'Expired',
        lowStockFilter: 'Low Stock ≤ 5',
        colProduct: 'Product',
        colCode: 'Code & Format',
        colTags: 'Tags',
        colProviderPrice: 'Provider',
        colFinalPrice: 'Selling Price',
        colStock: 'Stock',
        colExpiry: 'Nearest Expiry',
        colActions: 'Actions',
        noProductsFound: 'No products match your search or filter.',
        importTitle: 'Supplier Excel / CSV Import',
        importSub: 'Upload any wholesaler Excel (.xlsx, .xls) or CSV/TSV file. Map columns once and save per supplier.',
        step1: '1. Upload File',
        step2: '2. Map Columns',
        step3: '3. Dry-Run & Import',
        dropCsv: 'Drop a wholesaler Excel (.xlsx, .xls) or CSV file here, or click to browse',
        sheetLabel: 'Sheet',
        basketTitle: 'Counter Basket',
        basketEmpty: 'Scan a box or click "Add to Basket" to start a sale.',
        autoAddToggle: 'Auto-add scans to basket',
        addToBasket: 'Add to Basket',
        basketTotal: 'Total',
        cashGiven: 'Cash Given',
        cashPlaceholder: '0',
        exactCash: 'Exact',
        changeDue: 'Change Due',
        remainingDue: 'Remaining',
        confirmSale: 'Confirm Sale',
        clearBasket: 'Clear Basket',
        saleConfirmed: 'Sale recorded',
        itemsLabel: 'items',
        loadSampleCsv: 'Load Sample Wholesaler CSV',
        downloadSampleCsv: 'Download Sample',
        previewRows: 'Live Preview (First 5 Rows)',
        mapColumns: 'Column Mapping',
        required: 'Required',
        optional: 'Optional',
        ignoreColumn: '— Ignore —',
        supplierNamePlaceholder: 'Supplier name (e.g. Grossiste Alpha)',
        saveProfile: 'Save Profile',
        loadProfile: 'Load saved profile...',
        dryRunTitle: 'Dry-Run Summary',
        newToAdd: 'New Products',
        pricesToUpdate: 'Provider Prices Updated',
        customPreserved: 'Custom Prices Preserved',
        invalidRows: 'Skipped Rows',
        updateNamesCheck: 'Also update names on existing products (never overwrites custom prices, tags, or notes)',
        runImport: 'Execute Import',
        importSuccess: 'Supplier catalog imported successfully!',
        settingsTitle: 'Hardware & Counter Settings',
        currency: 'Currency Symbol',
        maxDelayLabel: 'HID Scanner Max Keystroke Delay',
        azertyLabel: 'AZERTY → QWERTY Scanner Fix',
        azertyHint: 'Translates French AZERTY Windows characters (&é"\'(-è_çà) emitted by US-layout USB scanners into 1234567890.',
        audioLabel: 'Web Audio Feedback Beeps',
        thresholdLabel: 'Near-Expiry Warning Threshold (days)',
        dataPortability: 'Backup & Data Portability',
        exportBackup: 'Export JSON Backup',
        importBackup: 'Restore JSON Backup',
        exportCsv: 'Export Inventory CSV',
        backupNow: 'Backup Now',
        restoreBackup: 'Restore Backup',
        openBackupFolder: 'Open Folder',
        backupFolderLabel: 'Daily automatic SQLite backups (keeps latest 30):',
        restoreConfirmTitle: 'Restore SQLite Backup',
        restoreConfirmMsg: 'Choose a .db backup to replace the current database. A safety pre-restore snapshot will be saved first.',
        resetDemo: 'Reset Demo Data',
        clearAll: 'Clear All Data',
        totalProducts: 'Total Products',
        customPriced: 'Custom Priced',
        expiringSoon: 'Expiring < 90d',
        lowStockKpi: 'Low Stock',
        confirmAction: 'Confirm',
        outOfStock: 'Out of Stock',
        outOfStockBadge: 'Out of Stock (0)',
        outOfStockCannotSell: 'Out of stock — cannot sell',
        stockLimitReached: 'Stock limit reached: only {count} available',
        maxAvailable: 'Max: {count}',
        autoCalcBatches: 'Auto-calculated from batches',
        pcsUnit: 'pcs',
        expPrefix: 'Exp',
        qtyLabel: 'Qty',
        errInsufficientCash: 'Cash given is less than total',
        errInvalidQty: 'Invalid quantity or price',
        errProductNotFound: 'Product not found',
        errInsufficientStock: 'Insufficient stock: only {count} available',
    },
    fr: {
        appName: 'PharmaScan',
        counterBadge: 'Comptoir Pharmacie',
        navScan: 'Comptoir Scan',
        navInventory: 'Inventaire',
        navImport: 'Import Fournisseur',
        navSettings: 'Paramètres',
        scannerConnected: 'Scanner USB Prêt',
        scannerPaused: 'Scanner en Pause',
        simDockToggle: 'Simuler un Scan',
        simGs1Known: 'Médicament GS1 Connu',
        simGs1NearExp: 'Lot Péremption Proche',
        simUnknown: 'Boîte Inconnue (Ajout)',
        simEanPara: 'Parapharmacie EAN-13',
        simJsonQr: 'QR JSON Fournisseur',
        searchPlaceholder: 'Scanner un code, GS1 DataMatrix, QR, ou appuyer sur "/" pour chercher...',
        shortcutSearch: 'Chercher',
        shortcutClear: 'Effacer',
        shortcutEdit: 'Modifier',
        emptyScanTitle: 'Comptoir Prêt pour le Prochain Scan',
        emptyScanDesc: 'Pointez votre scanner USB 2D sur une boîte, un QR code ou un code-barres sans cliquer dans la barre.',
        recentScans: 'Scans Récents',
        noRecentScans: 'Aucun article scanné durant cette session.',
        customOverride: 'Prix Personnalisé',
        providerDefault: 'Prix Fournisseur',
        manualEntry: 'Saisie Manuelle',
        sellingPrice: 'Prix de Vente',
        providerBase: 'Base Fournisseur',
        stock: 'Stock Total',
        batchesFefo: 'Lots FEFO',
        scannedBatch: 'Lot GS1 Scanné',
        gtin: 'GTIN',
        lot: 'Lot',
        expiry: 'Expiration',
        serial: 'Série',
        expired: 'Expiré',
        nearExpiry: 'Péremption Proche',
        valid: 'Valide',
        daysLeft: 'j restants',
        daysAgo: 'j dépassés',
        lowStock: 'Stock Faible',
        notes: 'Notes du Pharmacien',
        noNotes: 'Cliquez sur Modifier pour ajouter des notes de posologie ou conservation...',
        editProduct: 'Modifier Produit',
        addBatchBtn: 'Ajouter Lot',
        clearNext: 'Effacer',
        addTag: '+ Tag',
        addProduct: 'Ajouter Produit',
        quickAddTitle: 'Code Inconnu — Ajout Rapide',
        quickAddSub: 'Tabulez Nom → Prix → Tags → Qté puis Entrée pour enregistrer.',
        editProductTitle: 'Modifier Produit & Lots',
        productName: 'Nom du produit',
        brandForm: 'Marque / Forme / Dosage',
        codeGtin: 'Code / GTIN',
        tagsComma: 'Tags (séparés par virgule)',
        initialStock: 'Qté Initiale',
        saveProduct: 'Enregistrer',
        cancel: 'Annuler',
        confirmDelete: 'Confirmer la suppression',
        resetToProvider: 'Prix Fournisseur',
        all: 'Tous',
        customPriceFilter: 'Prix Personnalisé',
        nearExpiryFilter: 'Expire < 90j',
        expiredFilter: 'Expirés',
        lowStockFilter: 'Stock Faible ≤ 5',
        colProduct: 'Produit',
        colCode: 'Code & Format',
        colTags: 'Tags',
        colProviderPrice: 'Fournisseur',
        colFinalPrice: 'Prix de Vente',
        colStock: 'Stock',
        colExpiry: 'Prochaine Exp.',
        colActions: 'Actions',
        noProductsFound: 'Aucun produit ne correspond à votre recherche.',
        importTitle: 'Import Excel / CSV Fournisseur',
        importSub: 'Importez n\'importe quel fichier Excel (.xlsx, .xls) ou CSV/TSV grossiste. Sauvegardez le profil par fournisseur.',
        step1: '1. Fichier',
        step2: '2. Colonnes',
        step3: '3. Aperçu & Import',
        dropCsv: 'Glissez-déposez un fichier Excel (.xlsx, .xls) ou CSV ici, ou cliquez pour parcourir',
        sheetLabel: 'Feuille',
        basketTitle: 'Panier Comptoir',
        basketEmpty: 'Scannez une boîte ou cliquez sur « Ajouter au panier » pour démarrer une vente.',
        autoAddToggle: 'Ajouter auto au panier',
        addToBasket: 'Ajouter au panier',
        basketTotal: 'Total',
        cashGiven: 'Montant reçu',
        cashPlaceholder: '0',
        exactCash: 'Exact',
        changeDue: 'Monnaie à rendre',
        remainingDue: 'Reste à payer',
        confirmSale: 'Confirmer la vente',
        clearBasket: 'Vider le panier',
        saleConfirmed: 'Vente enregistrée',
        itemsLabel: 'articles',
        loadSampleCsv: 'Charger CSV Grossiste Démo',
        downloadSampleCsv: 'Télécharger Modèle',
        previewRows: 'Aperçu en Direct (5 premières lignes)',
        mapColumns: 'Correspondance des Colonnes',
        required: 'Requis',
        optional: 'Optionnel',
        ignoreColumn: '— Ignorer —',
        supplierNamePlaceholder: 'Nom fournisseur (ex. Grossiste Alpha)',
        saveProfile: 'Sauvegarder Profil',
        loadProfile: 'Charger un profil...',
        dryRunTitle: 'Résumé Avant Import',
        newToAdd: 'Nouveaux Produits',
        pricesToUpdate: 'Prix Fournisseurs Maj',
        customPreserved: 'Prix Perso Préservés',
        invalidRows: 'Lignes Ignorées',
        updateNamesCheck: 'Mettre à jour les noms existants (ne modifie jamais vos prix, tags ou notes)',
        runImport: 'Lancer l\'Import',
        importSuccess: 'Catalogue fournisseur importé avec succès !',
        settingsTitle: 'Paramètres Matériel & Comptoir',
        currency: 'Symbole Devise',
        maxDelayLabel: 'Délai Max Entre Touches Scanner HID',
        azertyLabel: 'Correction AZERTY → QWERTY',
        azertyHint: 'Convertit les caractères Windows AZERTY (&é"\'(-è_çà) envoyés par un scanner USB US en 1234567890.',
        audioLabel: 'Bips Sonores (Web Audio)',
        thresholdLabel: 'Seuil Alerte Péremption (jours)',
        dataPortability: 'Sauvegarde & Portabilité',
        exportBackup: 'Exporter Sauvegarde JSON',
        importBackup: 'Restaurer Sauvegarde JSON',
        exportCsv: 'Exporter Inventaire CSV',
        backupNow: 'Sauvegarder',
        restoreBackup: 'Restaurer Backup',
        openBackupFolder: 'Ouvrir Dossier',
        backupFolderLabel: 'Sauvegardes SQLite automatiques quotidiennes (30 dernières) :',
        restoreConfirmTitle: 'Restaurer une sauvegarde SQLite',
        restoreConfirmMsg: 'Choisissez un fichier .db pour remplacer la base actuelle. Une sauvegarde de sécurité sera créée avant.',
        resetDemo: 'Réinitialiser Démo',
        clearAll: 'Tout Effacer',
        totalProducts: 'Total Produits',
        customPriced: 'Prix Personnalisés',
        expiringSoon: 'Expire < 90j',
        lowStockKpi: 'Stock Faible',
        confirmAction: 'Confirmer',
        outOfStock: 'Rupture de stock',
        outOfStockBadge: 'Rupture (0)',
        outOfStockCannotSell: 'Rupture de stock — vente impossible',
        stockLimitReached: 'Stock maximum atteint : {count} disponible(s)',
        maxAvailable: 'Max : {count}',
        autoCalcBatches: 'Calculé automatiquement depuis les lots',
        pcsUnit: 'pcs',
        expPrefix: 'Exp',
        qtyLabel: 'Qté',
        errInsufficientCash: 'Montant reçu inférieur au total',
        errInvalidQty: 'Quantité ou prix invalide',
        errProductNotFound: 'Produit introuvable',
        errInsufficientStock: 'Stock insuffisant : {count} disponible(s)',
    },
    ar: {
        appName: 'فارماسكان',
        counterBadge: 'مكتب الصيدلية',
        navScan: 'شاشة المسح',
        navInventory: 'المخزون',
        navImport: 'استيراد الموردين',
        navSettings: 'الإعدادات',
        scannerConnected: 'ماسح USB جاهز',
        scannerPaused: 'الماسح متوقف مؤقتاً',
        simDockToggle: 'محاكاة المسح',
        simGs1Known: 'دواء GS1 موجود',
        simGs1NearExp: 'دفعة قريبة الانتهاء',
        simUnknown: 'علبة غير معروفة (إضافة)',
        simEanPara: 'شبه صيدلاني EAN-13',
        simJsonQr: 'QR مورد JSON',
        searchPlaceholder: 'امسح الباركود أو GS1 أو QR، أو اضغط "/" للبحث...',
        shortcutSearch: 'بحث',
        shortcutClear: 'مسح',
        shortcutEdit: 'تعديل',
        emptyScanTitle: 'جاهز للمسح التالي',
        emptyScanDesc: 'وجّه ماسح USB نحو أي علبة دواء أو رمز QR أو باركود مباشرة دون النقر على مربع البحث.',
        recentScans: 'عمليات المسح الأخيرة',
        noRecentScans: 'لم يتم مسح أي منتج في هذه الجلسة بعد.',
        customOverride: 'سعر مخصص',
        providerDefault: 'سعر المورد',
        manualEntry: 'إدخال يدوي',
        sellingPrice: 'سعر البيع',
        providerBase: 'سعر المورد',
        stock: 'إجمالي المخزون',
        batchesFefo: 'الدفعات (FEFO)',
        scannedBatch: 'الدفعة الممسوحة GS1',
        gtin: 'GTIN',
        lot: 'الدفعة',
        expiry: 'الانتهاء',
        serial: 'التسلسلي',
        expired: 'منتهي الصلاحية',
        nearExpiry: 'قريب الانتهاء',
        valid: 'صالح',
        daysLeft: 'يوم متبقي',
        daysAgo: 'يوم مضى',
        lowStock: 'مخزون منخفض',
        notes: 'ملاحظات الصيدلي',
        noNotes: 'اضغط تعديل لإضافة ملاحظات الجرعة أو الحفظ...',
        editProduct: 'تعديل المنتج',
        addBatchBtn: 'إضافة دفعة',
        clearNext: 'مسح',
        addTag: '+ وسم',
        addProduct: 'إضافة منتج',
        quickAddTitle: 'رمز غير معروف — إضافة سريعة',
        quickAddSub: 'تنقّل بزر Tab بين الاسم ← السعر ← الوسوم ← الكمية ثم Enter للحفظ.',
        editProductTitle: 'تعديل المنتج والدفعات',
        productName: 'اسم المنتج',
        brandForm: 'العلامة / الشكل / التركيز',
        codeGtin: 'الرمز / GTIN',
        tagsComma: 'الوسوم (مفصولة بفاصلة)',
        initialStock: 'الكمية الابتدائية',
        saveProduct: 'حفظ المنتج',
        cancel: 'إلغاء',
        confirmDelete: 'تأكيد الحذف',
        resetToProvider: 'إعادة لسعر المورد',
        all: 'الكل',
        customPriceFilter: 'سعر مخصص',
        nearExpiryFilter: 'ينتهي خلال 90 يوم',
        expiredFilter: 'منتهي الصلاحية',
        lowStockFilter: 'مخزون منخفض ≤ 5',
        colProduct: 'المنتج',
        colCode: 'الرمز والصيغة',
        colTags: 'الوسوم',
        colProviderPrice: 'المورد',
        colFinalPrice: 'سعر البيع',
        colStock: 'المخزون',
        colExpiry: 'أقرب صلاحية',
        colActions: 'إجراءات',
        noProductsFound: 'لا توجد منتجات مطابقة للبحث أو الفلتر.',
        importTitle: 'استيراد ملفات الموردين (Excel / CSV)',
        importSub: 'ارفع أي ملف Excel (.xlsx, .xls) أو CSV/TSV من أي موزع، اربط الأعمدة مرة واحدة واحفظ الملف لكل مورد.',
        step1: '1. رفع الملف',
        step2: '2. ربط الأعمدة',
        step3: '3. المعاينة والاستيراد',
        dropCsv: 'اسحب وأفلت ملف Excel (.xlsx, .xls) أو CSV هنا، أو انقر للاختيار',
        sheetLabel: 'الورقة',
        basketTitle: 'سلة البيع',
        basketEmpty: 'امسح علبة أو اضغط «إضافة إلى السلة» لبدء البيع.',
        autoAddToggle: 'إضافة المسح تلقائياً للسلة',
        addToBasket: 'إضافة إلى السلة',
        basketTotal: 'الإجمالي',
        cashGiven: 'المبلغ المدفوع',
        cashPlaceholder: '0',
        exactCash: 'المبلغ بالضبط',
        changeDue: 'الباقي للزبون',
        remainingDue: 'المتبقي',
        confirmSale: 'تأكيد البيع',
        clearBasket: 'إفراغ السلة',
        saleConfirmed: 'تم تسجيل البيع',
        itemsLabel: 'عناصر',
        loadSampleCsv: 'تحميل ملف موزع تجريبي',
        downloadSampleCsv: 'تنزيل نموذج',
        previewRows: 'معاينة مباشرة (أول 5 صفوف)',
        mapColumns: 'ربط الأعمدة',
        required: 'مطلوب',
        optional: 'اختياري',
        ignoreColumn: '— تجاهل —',
        supplierNamePlaceholder: 'اسم المورد (مثال: موزع الأمل)',
        saveProfile: 'حفظ الملف',
        loadProfile: 'تحميل ملف محفوظ...',
        dryRunTitle: 'ملخص قبل الاستيراد',
        newToAdd: 'منتجات جديدة',
        pricesToUpdate: 'أسعار موردين محدثة',
        customPreserved: 'أسعار مخصصة محفوظة',
        invalidRows: 'صفوف متجاهلة',
        updateNamesCheck: 'تحديث أسماء المنتجات الموجودة أيضاً (لا يمس الأسعار المخصصة أو الوسوم أو الملاحظات)',
        runImport: 'تنفيذ الاستيراد',
        importSuccess: 'تم استيراد كتالوج المورد بنجاح!',
        settingsTitle: 'إعدادات الماسح والعداد',
        currency: 'رمز العملة',
        maxDelayLabel: 'الفاصل الأقصى بين ضغطات الماسح HID',
        azertyLabel: 'إصلاح AZERTY ← QWERTY للماسح',
        azertyHint: 'يحوّل رموز ويندوز الفرنسية (&é"\'(-è_çà) الصادرة من الماسح إلى أرقام 1234567890.',
        audioLabel: 'التنبيهات الصوتية (Web Audio)',
        thresholdLabel: 'حد تنبيه قرب الانتهاء (بالأيام)',
        dataPortability: 'النسخ الاحتياطي ونقل البيانات',
        exportBackup: 'تصدير نسخة JSON',
        importBackup: 'استعادة نسخة JSON',
        exportCsv: 'تصدير المخزون CSV',
        backupNow: 'نسخ احتياطي الآن',
        restoreBackup: 'استعادة نسخة',
        openBackupFolder: 'فتح المجلد',
        backupFolderLabel: 'نسخ SQLite يومية تلقائية (يحتفظ بآخر 30 ملفاً):',
        restoreConfirmTitle: 'استعادة نسخة احتياطية SQLite',
        restoreConfirmMsg: 'اختر ملف .db لاستبدال قاعدة البيانات الحالية. سيتم حفظ نسخة أمان تلقائياً قبل الاستعادة.',
        resetDemo: 'إعادة البيانات التجريبية',
        clearAll: 'مسح جميع البيانات',
        totalProducts: 'إجمالي المنتجات',
        customPriced: 'أسعار مخصصة',
        expiringSoon: 'ينتهي خلال 90 يوم',
        lowStockKpi: 'مخزون منخفض',
        confirmAction: 'تأكيد',
        outOfStock: 'نفد المخزون',
        outOfStockBadge: 'نفد المخزون (0)',
        outOfStockCannotSell: 'نفد المخزون — لا يمكن البيع',
        stockLimitReached: 'تم بلوغ حد المخزون: المتوفر {count} فقط',
        maxAvailable: 'الحد: {count}',
        autoCalcBatches: 'يُحسب تلقائياً من الدفعات',
        pcsUnit: 'قطعة',
        expPrefix: 'صلاحية',
        qtyLabel: 'الكمية',
        errInsufficientCash: 'المبلغ المدفوع أقل من الإجمالي',
        errInvalidQty: 'كمية أو سعر غير صالح',
        errProductNotFound: 'المنتج غير موجود',
        errInsufficientStock: 'المخزون غير كافٍ: المتوفر {count} فقط',
    },
};

// ============================================================================
// 2. REALISTIC ALGERIAN PHARMACY SEED DATA (Priced in DA)
// ============================================================================
const DEFAULT_SETTINGS = {
    currency: 'DA',
    maxDelayMs: 60,
    azertyFix: false,
    audioEnabled: true,
    nearExpiryDays: 90,
    language: 'en',
};

const SEED_PRODUCTS = [
    {
        id: 'p-1',
        code: '03400930000124',
        altCodes: ['3400930000124'],
        format: 'GS1 DataMatrix',
        name: 'Augmentin 1g / 125mg',
        brand: 'GSK · 14 Sachets (Amoxicillin / Clavulanic Acid)',
        tags: ['Prescription', 'Antibiotic'],
        providerPrice: 1120,
        customPrice: null,
        stock: 28,
        source: 'provider',
        notes: 'Take at the start of a meal to minimize GI intolerance. Complete full course.',
        updatedAt: '2026-12-20T09:00:00Z',
    },
    {
        id: 'p-2',
        code: '03400930000230',
        altCodes: ['3400930000230'],
        format: 'GS1 DataMatrix',
        name: 'Doliprane 1000mg',
        brand: 'Sanofi · 8 Effervescent Tablets',
        tags: ['OTC', 'Pain Relief'],
        providerPrice: 185,
        customPrice: 210,
        stock: 19,
        source: 'provider',
        notes: 'Max 3g to 4g per day for adults. Space doses by at least 4–6 hours.',
        updatedAt: '2026-12-21T11:30:00Z',
    },
    {
        id: 'p-3',
        code: '03400930000346',
        altCodes: ['3400930000346'],
        format: 'GS1 DataMatrix',
        name: 'Lantus SoloStar 100 U/ml',
        brand: 'Sanofi · Insulin Glargine Pre-filled Pen',
        tags: ['Prescription', 'Cold Chain'],
        providerPrice: 1680,
        customPrice: null,
        stock: 4,
        source: 'provider',
        notes: 'Keep refrigerated at 2–8°C. Do not freeze. In-use pen valid 28 days at room temp.',
        updatedAt: '2026-12-19T14:15:00Z',
    },
    {
        id: 'p-4',
        code: '6130001000452',
        altCodes: ['06130001000452'],
        format: 'EAN-13',
        name: 'Vitamin D3 100,000 UI',
        brand: 'Cholecalciferol · 1 Oral Ampoule',
        tags: ['OTC', 'Supplement'],
        providerPrice: 310,
        customPrice: null,
        stock: 3,
        source: 'provider',
        notes: 'Best absorbed when taken with the main meal of the day.',
        updatedAt: '2026-12-15T08:45:00Z',
    },
    {
        id: 'p-5',
        code: '3401395376706',
        altCodes: [],
        format: 'EAN-13',
        name: 'Bioderma Sensibio H2O 500ml',
        brand: 'Bioderma · Micellar Cleansing Water',
        tags: ['Parapharmacy', 'Skincare'],
        providerPrice: 2450,
        customPrice: 2790,
        stock: 14,
        source: 'provider',
        notes: 'Sensitive skin bestseller. No-rinse formula.',
        updatedAt: '2026-12-18T16:20:00Z',
    },
    {
        id: 'p-6',
        code: '3337875733748',
        altCodes: [],
        format: 'EAN-13',
        name: 'Anthelios UVMune 400 SPF50+',
        brand: 'La Roche-Posay · Invisible Fluid 50ml',
        tags: ['Parapharmacy', 'Dermocosmetic'],
        providerPrice: 2950,
        customPrice: null,
        stock: 9,
        source: 'provider',
        notes: 'Shake well before use. Reapply every 2 hours in direct sunlight.',
        updatedAt: '2026-12-17T10:00:00Z',
    },
    {
        id: 'p-7',
        code: 'PHARMA-PED-009',
        altCodes: [],
        format: 'QR Code',
        name: 'Physiomer Baby Nasal Spray',
        brand: 'Physiomer · 115ml Isotonic Sea Water',
        tags: ['Pediatric', 'OTC'],
        providerPrice: 540,
        customPrice: 600,
        stock: 22,
        source: 'manual',
        notes: 'Gentle comfort tip safe from birth.',
        updatedAt: '2026-12-20T12:00:00Z',
    },
];

const SEED_BATCHES = [
    { id: 'b-1', productId: 'p-1', lot: 'AUG-26A', expiry: '2027-09-30', serial: 'SN884210', qty: 18 },
    { id: 'b-1b', productId: 'p-1', lot: 'AUG-26C', expiry: '2028-02-28', serial: 'SN884999', qty: 10 },
    { id: 'b-2', productId: 'p-2', lot: 'DLP-25C', expiry: '2027-01-25', serial: 'SN204912', qty: 19 },
    { id: 'b-3', productId: 'p-3', lot: 'LNT-26B', expiry: '2027-11-30', serial: 'SN991044', qty: 4 },
    { id: 'b-4', productId: 'p-4', lot: 'VD3-24A', expiry: '2026-11-15', serial: '', qty: 3 },
];

const SAMPLE_WHOLESALER_CSV = `Code_Article;Designation;Prix_Gros;Marque;Categorie;Lot;Date_Exp;Quantite
03400930000124;Augmentin 1g / 125mg;1150;GSK · 14 Sachets;Prescription,Antibiotic;AUG-27B;2028-04-30;35
03400930000230;Doliprane 1000mg;195;Sanofi · 8 Effervescent Tablets;OTC,Pain Relief;DLP-26D;2027-10-31;50
3401395376706;Bioderma Sensibio H2O 500ml;2520;Bioderma · Micellar Water;Parapharmacy,Skincare;;;12
6130009998811;Omeprazole 20mg Caps;380;Biopharm · 14 Caps;Prescription,Gastric;OMP-26Z;2027-12-31;30
3337875597388;Cicaplast Baume B5+ 40ml;1480;La Roche-Posay · 40ml;Parapharmacy,Skincare;CIC-26A;2028-01-15;16
6130007771234;Magnesium B6 30 Tabs;640;Upsa · 30 Tablets;OTC,Supplement;MAG-26K;2027-10-31;25`;

// ============================================================================
// 3. MODULAR STORAGE ADAPTER (Electron IPC -> node:sqlite in main process)
// ============================================================================
const STORAGE_KEYS = {
    products: 'products',
    batches: 'batches',
    providerMappings: 'providerMappings',
    scanHistory: 'scanHistory',
    settings: 'settings',
    isDemoData: 'isDemoData',
};

function getPharmaApi() {
    if (typeof window === 'undefined' || !window.pharmaAPI) {
        throw new Error('Desktop database bridge (window.pharmaAPI) is unavailable.');
    }
    return window.pharmaAPI;
}

const StorageAdapter = {
    _queue: Promise.resolve(),
    save(key, value, onError) {
        const run = async () => {
            const api = getPharmaApi();
            if (key === STORAGE_KEYS.products) return await api.saveProducts(value);
            if (key === STORAGE_KEYS.batches) return await api.saveBatches(value);
            if (key === STORAGE_KEYS.providerMappings) return await api.saveProviderMappings(value);
            if (key === STORAGE_KEYS.scanHistory) return await api.saveScanHistory(value);
            if (key === STORAGE_KEYS.settings) return await api.saveSettings(value);
            if (key === STORAGE_KEYS.isDemoData) return await api.setDemoFlag(Boolean(value));
            return null;
        };
        this._queue = this._queue.then(run, run).catch((err) => {
            console.error(`Failed to persist ${key}:`, err);
            if (onError) onError(err);
        });
        return this._queue;
    },
    async loadAll() {
        const data = await getPharmaApi().getAllState();
        return {
            products: Array.isArray(data.products) ? data.products : [],
            batches: Array.isArray(data.batches) ? data.batches : [],
            providerMappings: Array.isArray(data.providerMappings) ? data.providerMappings : [],
            scanHistory: Array.isArray(data.scanHistory) ? data.scanHistory : [],
            settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
            isDemoData: Boolean(data.isDemoData),
        };
    },
};

// ============================================================================
// 4. MULTI-FORMAT CODE PARSER (GS1 DataMatrix, JSON QR, EAN-13/8, UPC-A, C128)
// ============================================================================
function parseGs1Expiry(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return '';
    const yy = parseInt(yymmdd.slice(0, 2), 10);
    const mm = parseInt(yymmdd.slice(2, 4), 10);
    let dd = parseInt(yymmdd.slice(4, 6), 10);
    if (mm < 1 || mm > 12) return '';
    const year = 2000 + yy;
    if (dd === 0) dd = new Date(year, mm, 0).getDate(); // GS1 DD=00 -> last day of month
    const maxDay = new Date(year, mm, 0).getDate();
    if (dd < 1 || dd > maxDay) return '';
    return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

export function parseScannedCode(rawInput) {
    let raw = String(rawInput || '').trim();
    if (!raw) {
        return { raw: '', format: 'Unknown', lookupCode: '', altCodes: [], gtin: '', lot: '', expiry: '', serial: '', prefill: null };
    }

    let cleaned = raw
        .replace(/^(\]d2|\]Q3|\]E0|\]C1|\]d1)/i, '')
        .replace(/<GS>/gi, '\x1D')
        .replace(/\\x1D/gi, '\x1D');

    // 1) JSON QR code
    if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
        try {
            const obj = JSON.parse(cleaned);
            if (obj && typeof obj === 'object') {
                const lookupCode = String(obj.code || obj.gtin || obj.barcode || raw).trim();
                const altCodes = lookupCode.length === 14 && lookupCode.startsWith('0') ? [lookupCode.slice(1)] : [];
                return {
                    raw,
                    format: 'QR Code',
                    lookupCode,
                    altCodes,
                    gtin: obj.gtin || (lookupCode.length === 14 ? lookupCode : ''),
                    lot: obj.lot ? String(obj.lot) : '',
                    expiry: obj.expiry ? String(obj.expiry) : '',
                    serial: obj.serial ? String(obj.serial) : '',
                    prefill: {
                        name: obj.name ? String(obj.name) : '',
                        price: obj.price !== undefined ? String(obj.price) : '',
                        brand: obj.brand ? String(obj.brand) : '',
                        tags: Array.isArray(obj.tags) ? obj.tags.join(', ') : obj.tags ? String(obj.tags) : '',
                        stock: obj.stock !== undefined ? String(obj.stock) : '1',
                        notes: obj.notes ? String(obj.notes) : '',
                    },
                };
            }
        } catch {
            // Fallback to standard parsing
        }
    }

    // 2) Parenthesized GS1: (01)...(17)...(10)...(21)...
    if (/\(01\)\d{14}/.test(cleaned)) {
        const gtin = (cleaned.match(/\(01\)(\d{14})/) || [])[1] || '';
        const exp = (cleaned.match(/\(17\)(\d{6})/) || [])[1] || '';
        const lot = (cleaned.match(/\(10\)([^\(\x1D]+)/) || [])[1] || '';
        const serial = (cleaned.match(/\(21\)([^\(\x1D]+)/) || [])[1] || '';
        return {
            raw,
            format: 'GS1 DataMatrix',
            lookupCode: gtin,
            altCodes: gtin.startsWith('0') ? [gtin.slice(1)] : [],
            gtin,
            lot: lot.trim(),
            expiry: parseGs1Expiry(exp),
            serial: serial.trim(),
            prefill: null,
        };
    }

    // 3) Unparenthesized raw GS1 starting with 01 + 14 digits
    const strippedGs = cleaned.replace(/^\x1D+/, '');
    if (/^01\d{14}/.test(strippedGs) && strippedGs.length > 16) {
        let pos = 0;
        let gtin = '';
        let expiry = '';
        let lot = '';
        let serial = '';

        while (pos < strippedGs.length) {
            if (strippedGs[pos] === '\x1D') {
                pos += 1;
                continue;
            }
            const ai2 = strippedGs.slice(pos, pos + 2);
            if (ai2 === '01' && pos + 16 <= strippedGs.length) {
                gtin = strippedGs.slice(pos + 2, pos + 16);
                pos += 16;
            } else if (ai2 === '17' && pos + 8 <= strippedGs.length) {
                expiry = parseGs1Expiry(strippedGs.slice(pos + 2, pos + 8));
                pos += 8;
            } else if (ai2 === '10') {
                pos += 2;
                const nextGs = strippedGs.indexOf('\x1D', pos);
                if (nextGs !== -1) {
                    lot = strippedGs.slice(pos, nextGs);
                    pos = nextGs + 1;
                } else {
                    lot = strippedGs.slice(pos);
                    pos = strippedGs.length;
                }
            } else if (ai2 === '21') {
                pos += 2;
                const nextGs = strippedGs.indexOf('\x1D', pos);
                if (nextGs !== -1) {
                    serial = strippedGs.slice(pos, nextGs);
                    pos = nextGs + 1;
                } else {
                    serial = strippedGs.slice(pos);
                    pos = strippedGs.length;
                }
            } else {
                break;
            }
        }

        if (gtin) {
            return {
                raw,
                format: 'GS1 DataMatrix',
                lookupCode: gtin,
                altCodes: gtin.startsWith('0') ? [gtin.slice(1)] : [],
                gtin,
                lot: lot.trim(),
                expiry,
                serial: serial.trim(),
                prefill: null,
            };
        }
    }

    // 4) 1D Barcodes
    if (/^\d{13}$/.test(cleaned)) {
        return { raw, format: 'EAN-13', lookupCode: cleaned, altCodes: [`0${cleaned}`], gtin: `0${cleaned}`, lot: '', expiry: '', serial: '', prefill: null };
    }
    if (/^\d{8}$/.test(cleaned)) {
        return { raw, format: 'EAN-8', lookupCode: cleaned, altCodes: [], gtin: '', lot: '', expiry: '', serial: '', prefill: null };
    }
    if (/^\d{12}$/.test(cleaned)) {
        return { raw, format: 'UPC-A', lookupCode: cleaned, altCodes: [`0${cleaned}`, `00${cleaned}`], gtin: `00${cleaned}`, lot: '', expiry: '', serial: '', prefill: null };
    }

    const isQrLike = /[-_:\/]/.test(cleaned) || /[A-Za-z]/.test(cleaned);
    return { raw, format: isQrLike ? 'QR Code' : 'Code 128', lookupCode: cleaned, altCodes: [], gtin: '', lot: '', expiry: '', serial: '', prefill: null };
}

// ============================================================================
// 5. AZERTY FIX & WEB AUDIO FEEDBACK
// ============================================================================
const AZERTY_MAP = {
    '&': '1', é: '2', '"': '3', "'": '4', '(': '5', '-': '6', è: '7', _: '8', ç: '9', à: '0',
    a: 'q', A: 'Q', z: 'w', Z: 'W', q: 'a', Q: 'A', w: 'z', W: 'Z', ',': 'm', '?': 'M', ';': ',', ':': '.', '!': '/',
};
const translateAzertyKey = (k) => (k.length === 1 ? AZERTY_MAP[k] || k : k);

function playAudioTone(type, enabled) {
    if (!enabled) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        const now = ctx.currentTime;
        if (type === 'ok') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1046, now);
            gain.gain.setValueAtTime(0.06, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
            osc.start(now);
            osc.stop(now + 0.12);
        } else if (type === 'unknown') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(360, now);
            osc.frequency.setValueAtTime(520, now + 0.08);
            gain.gain.setValueAtTime(0.07, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
            osc.start(now);
            osc.stop(now + 0.21);
        } else if (type === 'warn') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(420, now);
            osc.frequency.setValueAtTime(300, now + 0.11);
            gain.gain.setValueAtTime(0.06, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
            osc.start(now);
            osc.stop(now + 0.27);
        }
    } catch {
        // Ignore audio errors
    }
}

// ============================================================================
// 6. HELPERS (Expiry, Formatting, CSV, Badges)
// ============================================================================
function getDaysUntil(dateStr) {
    if (!dateStr) return null;
    const target = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getExpiryStatus(dateStr, thresholdDays = 90) {
    const days = getDaysUntil(dateStr);
    if (days === null) return { status: 'none', days: null };
    if (days < 0) return { status: 'expired', days };
    if (days <= thresholdDays) return { status: 'near', days };
    return { status: 'valid', days };
}

function formatPrice(val, currency = 'DA') {
    const num = Number(val);
    if (Number.isNaN(num)) return `0 ${currency}`;
    return `${num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${currency}`;
}

function getFinalPrice(p) {
    return p.customPrice !== null && p.customPrice !== undefined && p.customPrice !== ''
        ? Number(p.customPrice)
        : Number(p.providerPrice || 0);
}

function hasCustomOverride(p) {
    return (
        p.customPrice !== null &&
        p.customPrice !== undefined &&
        p.customPrice !== '' &&
        Number(p.customPrice) !== Number(p.providerPrice)
    );
}

function parseCsvRobust(text) {
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    if (!cleaned) return { headers: [], rows: [], delimiter: ',' };
    const firstLine = cleaned.split(/\r?\n/)[0] || '';
    const semi = (firstLine.match(/;/g) || []).length;
    const tab = (firstLine.match(/\t/g) || []).length;
    const comma = (firstLine.match(/,/g) || []).length;
    let delimiter = ',';
    if (semi >= comma && semi >= tab && semi > 0) delimiter = ';';
    else if (tab >= comma && tab > semi && tab > 0) delimiter = '\t';

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < cleaned.length; i++) {
        const ch = cleaned[i];
        const next = cleaned[i + 1];
        if (inQuotes) {
            if (ch === '"' && next === '"') { field += '"'; i++; }
            else if (ch === '"') inQuotes = false;
            else field += ch;
        } else {
            if (ch === '"') inQuotes = true;
            else if (ch === delimiter) { row.push(field.trim()); field = ''; }
            else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && next === '\n') i++;
                row.push(field.trim());
                if (row.some((c) => c !== '')) rows.push(row);
                row = [];
                field = '';
            } else field += ch;
        }
    }
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    if (rows.length === 0) return { headers: [], rows: [], delimiter };
    return { headers: rows[0].map((h, i) => h || `Column ${i + 1}`), rows: rows.slice(1), delimiter };
}

function getTagStyle() {
    return 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]';
}

function getFormatBadgeStyle() {
    return 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]';
}

export function getActiveProductBatches(productId, allBatches) {
    if (!productId || !Array.isArray(allBatches)) return [];
    return allBatches
        .filter((b) => b.productId === productId && Number(b.qty) > 0)
        .sort((a, b) => {
            const aExp = String(a.expiry || '').trim();
            const bExp = String(b.expiry || '').trim();
            if (!aExp && !bExp) return 0;
            if (!aExp) return 1;
            if (!bExp) return -1;
            return aExp.localeCompare(bExp);
        });
}

export function getAvailableStock(product, allBatches) {
    if (!product) return 0;
    const active = getActiveProductBatches(product.id, allBatches);
    if (active.length > 0) {
        return active.reduce((sum, b) => sum + Number(b.qty || 0), 0);
    }
    return Math.max(0, Math.floor(Number(product.stock) || 0));
}

// ============================================================================
// 7. MAIN APPLICATION
// ============================================================================
export default function App() {
    const [products, setProducts] = useState([]);
    const [batches, setBatches] = useState([]);
    const [providerMappings, setProviderMappings] = useState([]);
    const [scanHistory, setScanHistory] = useState([]);
    const [settings, setSettings] = useState(DEFAULT_SETTINGS);
    const [isDemoData, setIsDemoData] = useState(false);
    const [isHydrated, setIsHydrated] = useState(false);
    const [loadError, setLoadError] = useState(null);
    const [backupDir, setBackupDir] = useState('');
    const [backupBusy, setBackupBusy] = useState(false);
    const lastSavedRef = useRef({});

    const [activeView, setActiveView] = useState('scan');
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [simDockOpen, setSimDockOpen] = useState(true);

    // Scan Counter state
    const [activeProductId, setActiveProductId] = useState(null);
    const [lastParsedScan, setLastParsedScan] = useState(null);
    const [manualQuery, setManualQuery] = useState('');
    const [showDropdown, setShowDropdown] = useState(false);
    const [inputFocused, setInputFocused] = useState(false);
    const [inlineTagInput, setInlineTagInput] = useState('');
    const [showInlineTag, setShowInlineTag] = useState(false);
    const searchInputRef = useRef(null);

    // Modals
    const [quickAddModal, setQuickAddModal] = useState(null);
    const [editModalProduct, setEditModalProduct] = useState(null);
    const [addBatchProduct, setAddBatchProduct] = useState(null);
    const [confirmDialog, setConfirmDialog] = useState(null);
    const [toast, setToast] = useState(null);

    // Inventory filters
    const [invSearch, setInvSearch] = useState('');
    const [invTagFilter, setInvTagFilter] = useState('');
    const [invStatusFilter, setInvStatusFilter] = useState('all');

    // Counter Basket & Change Calculator state
    const [basket, setBasket] = useState([]);
    const [autoAddToBasket, setAutoAddToBasket] = useState(true);
    const [basketOpen, setBasketOpen] = useState(true);
    const [cashGiven, setCashGiven] = useState('');
    const [saleBusy, setSaleBusy] = useState(false);

    // Import state
    const [csvRawName, setCsvRawName] = useState('');
    const [csvData, setCsvData] = useState(null);
    const [excelBuffer, setExcelBuffer] = useState(null);
    const [isDraggingImport, setIsDraggingImport] = useState(false);
    const [colMapping, setColMapping] = useState({ code: '', name: '', price: '', brand: '', tags: '', lot: '', expiry: '', stock: '' });
    const [supplierProfileName, setSupplierProfileName] = useState('');
    const [updateExistingNames, setUpdateExistingNames] = useState(false);

    const lang = settings.language || 'en';
    const t = I18N[lang] || I18N.en;
    const isRtl = lang === 'ar';

    const showToast = useCallback((msg, type = 'success') => {
        setToast({ msg, type });
        setTimeout(() => setToast(null), 3000);
    }, []);

    const applyDatabaseState = useCallback((data) => {
        const nextSettings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
        const nextProducts = Array.isArray(data.products) ? data.products : [];
        const nextBatches = Array.isArray(data.batches) ? data.batches : [];
        const nextMappings = Array.isArray(data.providerMappings) ? data.providerMappings : [];
        const nextHistory = Array.isArray(data.scanHistory) ? data.scanHistory : [];
        const nextDemo = Boolean(data.isDemoData);
        lastSavedRef.current = {
            products: nextProducts,
            batches: nextBatches,
            providerMappings: nextMappings,
            scanHistory: nextHistory,
            settings: nextSettings,
            isDemoData: nextDemo,
        };
        setProducts(nextProducts);
        setBatches(nextBatches);
        setProviderMappings(nextMappings);
        setScanHistory(nextHistory);
        setSettings(nextSettings);
        setIsDemoData(nextDemo);
    }, []);

    // Hydrate state from Electron main-process node:sqlite database
    const hydrateFromDatabase = useCallback(async (isCancelled = () => false) => {
        setLoadError(null);
        try {
            const data = await StorageAdapter.loadAll();
            if (isCancelled()) return;
            applyDatabaseState(data);
            setIsHydrated(true);
            try {
                const dir = await getPharmaApi().getBackupDir();
                if (!isCancelled() && dir) setBackupDir(dir);
            } catch {
                // Non-fatal
            }
        } catch (err) {
            if (isCancelled()) return;
            setLoadError(err?.message || 'Could not open local SQLite database.');
        }
    }, [applyDatabaseState]);

    useEffect(() => {
        let cancelled = false;
        hydrateFromDatabase(() => cancelled);
        return () => { cancelled = true; };
    }, [hydrateFromDatabase]);

    const handleSaveError = useCallback(() => {
        showToast('Failed to save changes to local SQLite database', 'error');
    }, [showToast]);

    // Persist changes to SQLite via ordered FIFO IPC queue
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.products === products) return;
        lastSavedRef.current.products = products;
        StorageAdapter.save(STORAGE_KEYS.products, products, handleSaveError);
    }, [isHydrated, products, handleSaveError]);
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.batches === batches) return;
        lastSavedRef.current.batches = batches;
        StorageAdapter.save(STORAGE_KEYS.batches, batches, handleSaveError);
    }, [isHydrated, batches, handleSaveError]);
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.providerMappings === providerMappings) return;
        lastSavedRef.current.providerMappings = providerMappings;
        StorageAdapter.save(STORAGE_KEYS.providerMappings, providerMappings, handleSaveError);
    }, [isHydrated, providerMappings, handleSaveError]);
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.scanHistory === scanHistory) return;
        lastSavedRef.current.scanHistory = scanHistory;
        StorageAdapter.save(STORAGE_KEYS.scanHistory, scanHistory, handleSaveError);
    }, [isHydrated, scanHistory, handleSaveError]);
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.settings === settings) return;
        lastSavedRef.current.settings = settings;
        StorageAdapter.save(STORAGE_KEYS.settings, settings, handleSaveError);
    }, [isHydrated, settings, handleSaveError]);
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.isDemoData === isDemoData) return;
        lastSavedRef.current.isDemoData = isDemoData;
        StorageAdapter.save(STORAGE_KEYS.isDemoData, isDemoData, handleSaveError);
    }, [isHydrated, isDemoData, handleSaveError]);

    useEffect(() => {
        document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
        document.documentElement.lang = lang;
    }, [isRtl, lang]);

    const findProductByParsed = useCallback(
        (parsed) => {
            const candidates = [parsed.lookupCode, parsed.gtin, ...(parsed.altCodes || [])].filter(Boolean).map((c) => c.toLowerCase());
            return products.find((p) => {
                const pCodes = [p.code, ...(p.altCodes || [])].filter(Boolean).map((c) => c.toLowerCase());
                return candidates.some((c) => pCodes.includes(c));
            });
        },
        [products]
    );

    const addToBasket = useCallback(
        (product) => {
            if (!product) return false;
            const liveProduct = products.find((p) => p.id === product.id) || product;
            const available = getAvailableStock(liveProduct, batches);
            if (available <= 0) {
                playAudioTone('warn', settings.audioEnabled);
                showToast(t.outOfStockCannotSell, 'error');
                return false;
            }
            const existing = basket.find((it) => it.productId === liveProduct.id);
            const currentQty = existing ? Number(existing.qty || 0) : 0;
            if (currentQty >= available) {
                playAudioTone('warn', settings.audioEnabled);
                showToast(t.stockLimitReached.replace('{count}', String(available)), 'error');
                return false;
            }
            const unitPrice = getFinalPrice(liveProduct);
            setBasket((prev) => {
                const idx = prev.findIndex((it) => it.productId === liveProduct.id);
                if (idx >= 0) {
                    return prev.map((it, i) => (i === idx ? { ...it, unitPrice, qty: it.qty + 1 } : it));
                }
                return [
                    ...prev,
                    {
                        productId: liveProduct.id,
                        code: liveProduct.code,
                        name: liveProduct.name,
                        unitPrice,
                        qty: 1,
                    },
                ];
            });
            return true;
        },
        [products, batches, basket, settings.audioEnabled, showToast, t.outOfStockCannotSell, t.stockLimitReached]
    );

    const updateBasketQty = useCallback(
        (productId, delta) => {
            if (delta > 0) {
                const liveProduct = products.find((p) => p.id === productId);
                const available = getAvailableStock(liveProduct, batches);
                const current = basket.find((it) => it.productId === productId);
                const currentQty = current ? Number(current.qty || 0) : 0;
                if (available <= 0) {
                    playAudioTone('warn', settings.audioEnabled);
                    showToast(t.outOfStockCannotSell, 'error');
                    return;
                }
                if (currentQty >= available) {
                    playAudioTone('warn', settings.audioEnabled);
                    showToast(t.stockLimitReached.replace('{count}', String(available)), 'error');
                    return;
                }
            }
            setBasket((prev) =>
                prev
                    .map((it) => (it.productId === productId ? { ...it, qty: it.qty + delta } : it))
                    .filter((it) => it.qty > 0)
            );
        },
        [products, batches, basket, settings.audioEnabled, showToast, t.outOfStockCannotSell, t.stockLimitReached]
    );

    const removeBasketItem = useCallback((productId) => {
        setBasket((prev) => prev.filter((it) => it.productId !== productId));
    }, []);

    const clearBasket = useCallback(() => {
        setBasket([]);
        setCashGiven('');
    }, []);

    const basketTotal = useMemo(
        () => basket.reduce((sum, it) => sum + Number(it.unitPrice || 0) * Number(it.qty || 0), 0),
        [basket]
    );
    const basketUnitCount = useMemo(
        () => basket.reduce((sum, it) => sum + Number(it.qty || 0), 0),
        [basket]
    );
    const cashGivenNum = cashGiven === '' ? 0 : Math.max(0, Number(cashGiven) || 0);
    const cashInsufficient = cashGiven !== '' && (!Number.isFinite(Number(cashGiven)) || Number(cashGiven) < basketTotal);
    const hasCashEntered = cashGiven !== '' && cashGivenNum > 0;
    const changeDue = cashGivenNum >= basketTotal && basketTotal > 0 ? cashGivenNum - basketTotal : 0;
    const remainingDue = hasCashEntered && cashGivenNum < basketTotal ? basketTotal - cashGivenNum : 0;

    const handleConfirmSale = async () => {
        if (basket.length === 0 || saleBusy || cashInsufficient) return;
        setSaleBusy(true);
        try {
            const payload = {
                items: basket.map((it) => ({
                    productId: it.productId,
                    code: it.code,
                    name: it.name,
                    unitPrice: Number(it.unitPrice || 0),
                    qty: Number(it.qty || 0),
                })),
                totalAmount: basketTotal,
                cashGiven: cashGiven === '' ? null : cashGivenNum,
                changeDue: cashGiven === '' ? null : Math.max(0, cashGivenNum - basketTotal),
            };
            const res = await getPharmaApi().completeSale(payload);
            if (!res || !res.ok) {
                if (res?.state) applyDatabaseState(res.state);
                const code = res?.errorCode;
                let msg = res?.message || 'Could not complete sale';
                if (code === 'OUT_OF_STOCK') msg = t.outOfStockCannotSell;
                else if (code === 'INSUFFICIENT_STOCK') {
                    msg = t.errInsufficientStock.replace('{count}', String(res?.details?.available ?? 0));
                } else if (code === 'INSUFFICIENT_CASH') msg = t.errInsufficientCash;
                else if (code === 'INVALID_QTY') msg = t.errInvalidQty;
                else if (code === 'PRODUCT_NOT_FOUND') msg = t.errProductNotFound;
                playAudioTone('warn', settings.audioEnabled);
                showToast(msg, 'error');
                return;
            }
            if (res.state) applyDatabaseState(res.state);
            setBasket([]);
            setCashGiven('');
            playAudioTone('ok', settings.audioEnabled);
            showToast(`${t.saleConfirmed} — ${formatPrice(res.sale?.total ?? basketTotal, settings.currency)}`);
            document.activeElement?.blur?.();
            setInputFocused(false);
        } catch (err) {
            console.error('Complete sale failed:', err);
            showToast(err?.message || 'Could not complete sale', 'error');
        } finally {
            setSaleBusy(false);
        }
    };

    const handleScan = useCallback(
        (rawString) => {
            const parsed = parseScannedCode(rawString);
            if (!parsed.lookupCode) return;
            setLastParsedScan(parsed);

            const found = findProductByParsed(parsed);
            if (found) {
                setActiveProductId(found.id);
                setActiveView('scan');
                setManualQuery('');
                setShowDropdown(false);
                const prodBatches = getActiveProductBatches(found.id, batches);
                const expiryToCheck = parsed.expiry || (prodBatches[0] && prodBatches[0].expiry) || '';
                const expInfo = getExpiryStatus(expiryToCheck, settings.nearExpiryDays);
                if (autoAddToBasket) {
                    const added = addToBasket(found);
                    if (added) {
                        playAudioTone(expInfo.status === 'expired' || expInfo.status === 'near' ? 'warn' : 'ok', settings.audioEnabled);
                    }
                } else {
                    playAudioTone(expInfo.status === 'expired' || expInfo.status === 'near' ? 'warn' : 'ok', settings.audioEnabled);
                }

                setScanHistory((prev) => {
                    const entry = {
                        id: `sh-${Date.now()}`,
                        productId: found.id,
                        name: found.name,
                        code: parsed.lookupCode,
                        format: parsed.format,
                        price: getFinalPrice(found),
                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    };
                    return [entry, ...prev.filter((h) => h.productId !== found.id)].slice(0, 6);
                });
            } else {
                playAudioTone('unknown', settings.audioEnabled);
                setQuickAddModal({ parsed });
            }
        },
        [findProductByParsed, batches, settings.nearExpiryDays, settings.audioEnabled, autoAddToBasket, addToBasket]
    );

    // Global HID Scanner Listener + Keyboard Shortcuts
    const scanBufferRef = useRef('');
    const lastKeyTimeRef = useRef(0);
    const anyModalOpen = Boolean(quickAddModal || editModalProduct || addBatchProduct || confirmDialog);
    const scannerActive = activeView === 'scan' && !inputFocused && !anyModalOpen && !showInlineTag;

    useEffect(() => {
        const onKeyDown = (e) => {
            const activeTag = document.activeElement?.tagName;
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
                return;
            }
            if (activeView === 'scan' && !anyModalOpen && !inputFocused && !showInlineTag) {
                if (e.key === '/') {
                    e.preventDefault();
                    searchInputRef.current?.focus();
                    return;
                }
                if (e.key === 'Escape') {
                    setActiveProductId(null);
                    setLastParsedScan(null);
                    scanBufferRef.current = '';
                    return;
                }
                if ((e.key === 'e' || e.key === 'E') && activeProductId && scanBufferRef.current.length === 0) {
                    const prod = products.find((p) => p.id === activeProductId);
                    if (prod) {
                        e.preventDefault();
                        setEditModalProduct(prod);
                        return;
                    }
                }
            }

            if (!scannerActive) return;

            const now = Date.now();
            const maxDelay = Number(settings.maxDelayMs) || 60;
            if (now - lastKeyTimeRef.current > maxDelay) scanBufferRef.current = '';
            lastKeyTimeRef.current = now;

            if (e.key === 'Enter' || (e.key === 'Tab' && scanBufferRef.current.length >= 4)) {
                if (scanBufferRef.current.length >= 3) {
                    e.preventDefault();
                    const code = scanBufferRef.current;
                    scanBufferRef.current = '';
                    handleScan(code);
                }
                return;
            }

            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                scanBufferRef.current += settings.azertyFix ? translateAzertyKey(e.key) : e.key;
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [scannerActive, activeView, anyModalOpen, inputFocused, showInlineTag, activeProductId, products, settings.maxDelayMs, settings.azertyFix, handleScan]);

    const activeProduct = useMemo(() => products.find((p) => p.id === activeProductId) || null, [products, activeProductId]);
    const activeBatches = useMemo(
        () => (activeProduct ? getActiveProductBatches(activeProduct.id, batches) : []),
        [batches, activeProduct]
    );
    const activeAvailableStock = useMemo(
        () => (activeProduct ? getAvailableStock(activeProduct, batches) : 0),
        [activeProduct, batches]
    );

    const allTags = useMemo(() => {
        const s = new Set();
        products.forEach((p) => (p.tags || []).forEach((tag) => s.add(tag)));
        return Array.from(s).sort();
    }, [products]);

    const stats = useMemo(() => {
        let customPriced = 0;
        let expiringSoon = 0;
        let expiredCount = 0;
        let lowStock = 0;
        products.forEach((p) => {
            if (hasCustomOverride(p)) customPriced++;
            const avail = getAvailableStock(p, batches);
            if (avail <= 5) lowStock++;
            const activeB = getActiveProductBatches(p.id, batches);
            const earliest = activeB.map((b) => b.expiry).filter(Boolean)[0];
            if (earliest) {
                const st = getExpiryStatus(earliest, settings.nearExpiryDays).status;
                if (st === 'expired') expiredCount++;
                else if (st === 'near') expiringSoon++;
            }
        });
        return { total: products.length, customPriced, expiringSoon, expiredCount, lowStock };
    }, [products, batches, settings.nearExpiryDays]);

    const manualMatches = useMemo(() => {
        const q = manualQuery.trim().toLowerCase();
        if (!q) return [];
        return products
            .filter(
                (p) =>
                    p.name.toLowerCase().includes(q) ||
                    p.code.toLowerCase().includes(q) ||
                    (p.brand || '').toLowerCase().includes(q) ||
                    (p.tags || []).some((tag) => tag.toLowerCase().includes(q))
            )
            .slice(0, 6);
    }, [manualQuery, products]);

    // Stock & Batch helpers
    const adjustBatchQty = (batchId, productId, delta) => {
        const nextBatches = batches
            .map((b) => (b.id === batchId ? { ...b, qty: Math.max(0, Math.floor(Number(b.qty || 0)) + delta) } : b))
            .filter((b) => Number(b.qty) > 0);
        const productActive = getActiveProductBatches(productId, nextBatches);
        const nextStock = productActive.reduce((sum, b) => sum + Number(b.qty || 0), 0);
        setProducts((prev) =>
            prev.map((p) => (p.id === productId ? { ...p, stock: nextStock } : p))
        );
        setBatches(nextBatches);
    };

    const adjustProductStock = (productId, delta) => {
        setProducts((prev) =>
            prev.map((p) => {
                if (p.id !== productId) return p;
                const active = getActiveProductBatches(productId, batches);
                if (active.length > 0) return p;
                return { ...p, stock: Math.max(0, Math.floor(Number(p.stock || 0)) + delta) };
            })
        );
    };

    const addInlineTag = (productId, newTag) => {
        const clean = newTag.trim();
        if (!clean) return;
        setProducts((prev) =>
            prev.map((p) => {
                if (p.id !== productId) return p;
                if ((p.tags || []).some((x) => x.toLowerCase() === clean.toLowerCase())) return p;
                return { ...p, tags: [...(p.tags || []), clean] };
            })
        );
        setInlineTagInput('');
        setShowInlineTag(false);
    };

    const removeInlineTag = (productId, tagToRemove) => {
        setProducts((prev) =>
            prev.map((p) => (p.id === productId ? { ...p, tags: (p.tags || []).filter((x) => x !== tagToRemove) } : p))
        );
    };

    const saveQuickAdd = (formData, modalBatches = []) => {
        const newId = `p-${Date.now()}`;
        const parsed = quickAddModal?.parsed || { format: 'Manual', altCodes: [], serial: '' };
        const validBatches = (Array.isArray(modalBatches) ? modalBatches : [])
            .map((b) => ({
                id: b.id || `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                productId: newId,
                lot: String(b.lot || '').trim(),
                expiry: String(b.expiry || '').trim(),
                serial: String(b.serial || parsed.serial || '').trim(),
                qty: Math.floor(Number(b.qty) || 0),
            }))
            .filter((b) => b.qty > 0);
        const computedStock =
            validBatches.length > 0
                ? validBatches.reduce((sum, b) => sum + b.qty, 0)
                : Math.max(0, Math.floor(Number(formData.stock) || 0));
        const newProduct = {
            id: newId,
            code: formData.code.trim(),
            altCodes:
                formData.code.trim().length === 14 && formData.code.trim().startsWith('0')
                    ? [formData.code.trim().slice(1)]
                    : parsed.altCodes || [],
            format: parsed.format || 'Manual',
            name: formData.name.trim(),
            brand: formData.brand.trim(),
            tags: formData.tags.split(',').map((s) => s.trim()).filter(Boolean),
            providerPrice: Number(formData.price) || 0,
            customPrice: null,
            stock: computedStock,
            source: 'manual',
            notes: formData.notes.trim(),
            updatedAt: new Date().toISOString(),
        };
        setProducts((prev) => [newProduct, ...prev]);
        if (validBatches.length > 0) {
            setBatches((prev) => [...validBatches, ...prev]);
        }
        setQuickAddModal(null);
        setActiveProductId(newId);
        setActiveView('scan');
        setIsDemoData(false);
        playAudioTone('ok', settings.audioEnabled);
        showToast(`Added "${newProduct.name}"`);
    };

    const saveEditedProduct = (updated, updatedBatches) => {
        const validBatches = (Array.isArray(updatedBatches) ? updatedBatches : [])
            .map((b) => ({
                ...b,
                productId: updated.id,
                lot: String(b.lot || '').trim(),
                expiry: String(b.expiry || '').trim(),
                serial: String(b.serial || '').trim(),
                qty: Math.floor(Number(b.qty) || 0),
            }))
            .filter((b) => b.qty > 0);
        const computedStock =
            validBatches.length > 0
                ? validBatches.reduce((sum, b) => sum + b.qty, 0)
                : Math.max(0, Math.floor(Number(updated.stock) || 0));
        setProducts((prev) =>
            prev.map((p) =>
                p.id === updated.id ? { ...updated, stock: computedStock, updatedAt: new Date().toISOString() } : p
            )
        );
        setBatches((prev) => [...prev.filter((b) => b.productId !== updated.id), ...validBatches]);
        setEditModalProduct(null);
        showToast(`Updated "${updated.name}"`);
    };

    const saveSingleBatch = (product, batchData) => {
        const qty = Math.floor(Number(batchData.qty) || 0);
        if (qty <= 0) return;
        const newBatch = {
            id: `b-${Date.now()}`,
            productId: product.id,
            lot: batchData.lot.trim(),
            expiry: batchData.expiry,
            serial: batchData.serial.trim(),
            qty,
        };
        const nextBatches = [newBatch, ...batches];
        const nextStock = getActiveProductBatches(product.id, nextBatches).reduce((sum, b) => sum + Number(b.qty || 0), 0);
        setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, stock: nextStock } : p)));
        setBatches(nextBatches);
        setAddBatchProduct(null);
        showToast(`Batch added to "${product.name}"`);
    };

    const deleteProduct = (prod) => {
        setConfirmDialog({
            title: t.confirmDelete,
            message: `Delete "${prod.name}" (${prod.code}) and all associated batches?`,
            danger: true,
            onConfirm: () => {
                setProducts((prev) => prev.filter((p) => p.id !== prod.id));
                setBatches((prev) => prev.filter((b) => b.productId !== prod.id));
                setScanHistory((prev) => prev.filter((h) => h.productId !== prod.id));
                if (activeProductId === prod.id) setActiveProductId(null);
                setConfirmDialog(null);
                showToast(`Deleted "${prod.name}"`, 'info');
            },
        });
    };

    // Filtered Inventory
    const filteredInventory = useMemo(() => {
        const q = invSearch.trim().toLowerCase();
        return products.filter((p) => {
            if (q) {
                const hit =
                    p.name.toLowerCase().includes(q) ||
                    p.code.toLowerCase().includes(q) ||
                    (p.brand || '').toLowerCase().includes(q) ||
                    (p.tags || []).some((tag) => tag.toLowerCase().includes(q));
                if (!hit) return false;
            }
            if (invTagFilter && !(p.tags || []).includes(invTagFilter)) return false;
            const activeB = getActiveProductBatches(p.id, batches);
            const avail = getAvailableStock(p, batches);
            const earliest = activeB.map((b) => b.expiry).filter(Boolean)[0];
            const expStatus = getExpiryStatus(earliest, settings.nearExpiryDays).status;
            if (invStatusFilter === 'custom' && !hasCustomOverride(p)) return false;
            if (invStatusFilter === 'near' && expStatus !== 'near') return false;
            if (invStatusFilter === 'expired' && expStatus !== 'expired') return false;
            if (invStatusFilter === 'low' && avail > 5) return false;
            return true;
        });
    }, [products, batches, invSearch, invTagFilter, invStatusFilter, settings.nearExpiryDays]);

    // Supplier Excel (.xlsx / .xls) & CSV/TSV Import Logic
    const autoMapHeaders = (headers) => {
        const findIdx = (patterns) => {
            const idx = headers.findIndex((h) => patterns.some((pt) => h.toLowerCase().includes(pt)));
            return idx >= 0 ? String(idx) : '';
        };
        setColMapping({
            code: findIdx(['code', 'gtin', 'ean', 'barcode', 'sku']),
            name: findIdx(['name', 'designation', 'product', 'produit']),
            price: findIdx(['price', 'prix', 'tarif']),
            brand: findIdx(['brand', 'marque', 'form', 'lab']),
            tags: findIdx(['tag', 'cat', 'group', 'famille']),
            lot: findIdx(['lot', 'batch']),
            expiry: findIdx(['exp', 'peremp', 'date']),
            stock: findIdx(['qty', 'quant', 'stock', 'qte']),
        });
    };

    const loadCsvText = (text, fileName) => {
        const parsed = parseCsvRobust(text);
        setExcelBuffer(null);
        setCsvData({ ...parsed, sheetNames: [], activeSheet: '', rawCells: null });
        setCsvRawName(fileName);
        autoMapHeaders(parsed.headers);
    };

    const handleImportFile = async (file) => {
        if (!file) return;
        const lower = file.name.toLowerCase();
        try {
            if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
                const buffer = await file.arrayBuffer();
                const parsed = parseSpreadsheetBuffer(buffer);
                setExcelBuffer(buffer);
                setCsvData(parsed);
                setCsvRawName(file.name);
                autoMapHeaders(parsed.headers);
            } else {
                const text = await file.text();
                loadCsvText(text, file.name);
            }
        } catch (err) {
            console.error('Spreadsheet read failed:', err);
            showToast(err?.message || 'Could not read spreadsheet file', 'error');
        }
    };

    const handleSheetChange = (sheetName) => {
        if (!excelBuffer) return;
        try {
            const parsed = parseSpreadsheetBuffer(excelBuffer, sheetName);
            setCsvData(parsed);
            autoMapHeaders(parsed.headers);
        } catch (err) {
            console.error('Sheet switch failed:', err);
            showToast(err?.message || 'Could not read selected sheet', 'error');
        }
    };

    const getImportFieldValue = (row, rowIdx, fieldKey) => {
        const colIdxStr = colMapping[fieldKey];
        if (colIdxStr === '' || colIdxStr === undefined) return '';
        const colIdx = Number(colIdxStr);
        if (csvData?.rawCells && csvData.rawCells[rowIdx]) {
            return extractSpreadsheetCell(csvData.rawCells[rowIdx][colIdx], fieldKey);
        }
        const val = (row[colIdx] || '').trim();
        if (fieldKey === 'expiry') return normalizeExcelDate(val);
        return val;
    };

    const dryRunSummary = useMemo(() => {
        if (!csvData || colMapping.code === '' || colMapping.name === '' || colMapping.price === '') {
            return { newCount: 0, updateCount: 0, customPreserved: 0, invalidCount: 0, ready: false };
        }
        let newCount = 0;
        let updateCount = 0;
        let customPreserved = 0;
        let invalidCount = 0;
        csvData.rows.forEach((row, rIdx) => {
            const code = getImportFieldValue(row, rIdx, 'code');
            const name = getImportFieldValue(row, rIdx, 'name');
            const price = normalizeNumericValue(getImportFieldValue(row, rIdx, 'price'));
            if (!code || !name || Number.isNaN(price)) { invalidCount++; return; }
            const existing = products.find((p) => p.code.toLowerCase() === code.toLowerCase() || (p.altCodes || []).includes(code));
            if (existing) {
                if (hasCustomOverride(existing)) customPreserved++;
                else updateCount++;
            } else newCount++;
        });
        return { newCount, updateCount, customPreserved, invalidCount, ready: true };
    }, [csvData, colMapping, products]);

    const executeCsvImport = async () => {
        if (!dryRunSummary.ready || !csvData) return;
        const rows = csvData.rows.map((row, rIdx) => {
            const code = getImportFieldValue(row, rIdx, 'code');
            const name = getImportFieldValue(row, rIdx, 'name');
            const rawPrice = getImportFieldValue(row, rIdx, 'price');
            const parsedPrice = normalizeNumericValue(rawPrice);
            const brand = getImportFieldValue(row, rIdx, 'brand');
            const rawTags = getImportFieldValue(row, rIdx, 'tags');
            const lot = getImportFieldValue(row, rIdx, 'lot');
            const expiry = getImportFieldValue(row, rIdx, 'expiry');
            const rawStock = getImportFieldValue(row, rIdx, 'stock');
            const parsedStock = normalizeNumericValue(rawStock);
            const parsed = code ? parseScannedCode(code) : { format: 'Manual', altCodes: [] };
            return {
                code,
                name,
                providerPrice: Number.isNaN(parsedPrice) ? rawPrice : parsedPrice,
                brand,
                tags: rawTags ? rawTags.split(/[,|]/).map((s) => s.trim()).filter(Boolean) : [],
                lot,
                expiry,
                stock: Number.isNaN(parsedStock) ? 0 : parsedStock,
                format: parsed.format,
                altCodes: parsed.altCodes || [],
            };
        });
        try {
            const res = await getPharmaApi().importProductsUpsert(rows, { updateExistingNames });
            if (res?.state) applyDatabaseState(res.state);
            showToast(t.importSuccess);
        } catch (err) {
            console.error('Supplier import failed:', err);
            showToast(err?.message || 'Import failed', 'error');
        }
    };

    const handleBackupNow = async () => {
        if (backupBusy) return;
        setBackupBusy(true);
        try {
            const res = await getPharmaApi().backupNow();
            if (res?.fileName) {
                showToast(`Backup saved: ${res.fileName}`);
            }
        } catch (err) {
            console.error('Backup failed:', err);
            showToast(err?.message || 'Backup failed', 'error');
        } finally {
            setBackupBusy(false);
        }
    };

    const handleRestoreBackup = () => {
        setConfirmDialog({
            title: t.restoreConfirmTitle,
            message: t.restoreConfirmMsg,
            danger: false,
            onConfirm: async () => {
                setConfirmDialog(null);
                setBackupBusy(true);
                try {
                    const res = await getPharmaApi().restoreBackup();
                    if (res?.canceled) return;
                    if (res?.ok && res.state) {
                        applyDatabaseState(res.state);
                        setActiveProductId(null);
                        setLastParsedScan(null);
                        showToast(`Restored from ${res.restoredFrom}`);
                    }
                } catch (err) {
                    console.error('Restore failed:', err);
                    showToast(err?.message || 'Restore failed', 'error');
                } finally {
                    setBackupBusy(false);
                }
            },
        });
    };

    const downloadFile = (content, filename, mime) => {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    };

    const exportFullBackup = () => {
        downloadFile(
            JSON.stringify({ exportedAt: new Date().toISOString(), products, batches, providerMappings, settings }, null, 2),
            `pharmascan-backup-${new Date().toISOString().slice(0, 10)}.json`,
            'application/json'
        );
        showToast('Backup JSON downloaded');
    };

    const exportInventoryCsv = () => {
        const header = ['Code', 'Format', 'Name', 'Brand', 'Tags', 'ProviderPrice', 'CustomPrice', 'FinalPrice', 'Stock', 'Notes'];
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const lines = [
            header.join(','),
            ...products.map((p) =>
                [esc(p.code), esc(p.format), esc(p.name), esc(p.brand), esc((p.tags || []).join('|')), p.providerPrice, p.customPrice ?? '', getFinalPrice(p), p.stock, esc(p.notes)].join(',')
            ),
        ];
        downloadFile('\uFEFF' + lines.join('\n'), `pharmascan-inventory-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
        showToast('Inventory CSV exported');
    };

    const navItems = [
        { id: 'scan', label: t.navScan, icon: ScanBarcode },
        { id: 'inventory', label: t.navInventory, icon: Package },
        { id: 'import', label: t.navImport, icon: Upload },
        { id: 'settings', label: t.navSettings, icon: Settings },
    ];

    const currentNav = navItems.find((n) => n.id === activeView) || navItems[0];

    if (!isHydrated) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-[#0F172A] p-6">
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 max-w-sm w-full text-center shadow-sm space-y-4">
                    <div className={`w-12 h-12 rounded-xl border flex items-center justify-center mx-auto ${loadError ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' : 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'}`}>
                        {loadError ? <AlertTriangle className="w-6 h-6" /> : <ScanBarcode className="w-6 h-6 animate-pulse" />}
                    </div>
                    {loadError ? (
                        <>
                            <h2 className="text-base font-bold text-[#0F172A]">Local Database Error</h2>
                            <p className="text-xs text-[#475569] leading-relaxed">{loadError}</p>
                            <button
                                onClick={() => hydrateFromDatabase()}
                                className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold shadow-xs transition-colors"
                            >
                                Retry
                            </button>
                        </>
                    ) : (
                        <p className="text-sm font-semibold text-[#475569]">Loading local pharmacy database…</p>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A] font-sans antialiased selection:bg-[#ECFDF5] selection:text-[#047857]">
            {/* Mobile Sidebar Backdrop */}
            {sidebarOpen && (
                <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-30 lg:hidden" onClick={() => setSidebarOpen(false)} />
            )}

            {/* ================================================================== */}
            {/* LEFT SIDEBAR (240px Fixed, Refined Clinical SaaS)                  */}
            {/* ================================================================== */}
            <aside
                className={`fixed lg:static inset-y-0 ${isRtl ? 'right-0 border-l' : 'left-0 border-r'
                    } z-40 w-[240px] bg-white border-[#E2E8F0] flex flex-col transition-transform duration-200 shrink-0 ${sidebarOpen ? 'translate-x-0' : isRtl ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'
                    }`}
            >
                {/* Brand Header */}
                <div className="h-16 px-4 flex items-center gap-3 border-b border-[#E2E8F0]">
                    <div className="w-9 h-9 rounded-xl bg-[#059669] text-white flex items-center justify-center shadow-xs shrink-0">
                        <ScanBarcode className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="font-bold text-[15px] tracking-tight text-[#0F172A] leading-none">{t.appName}</div>
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                            {t.counterBadge}
                        </span>
                    </div>
                </div>

                {/* Navigation Links */}
                <nav className="flex-1 px-3 py-4 space-y-1">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const active = activeView === item.id;
                        return (
                            <button
                                key={item.id}
                                onClick={() => {
                                    setActiveView(item.id);
                                    setSidebarOpen(false);
                                }}
                                className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all ${active
                                    ? 'bg-[#ECFDF5] text-[#059669]'
                                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                                    }`}
                            >
                                {active && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[#059669]" />}
                                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#059669]' : 'text-[#94A3B8]'}`} />
                                <span className="truncate">{item.label}</span>
                                {item.id === 'inventory' && (
                                    <span className={`ml-auto text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${active ? 'bg-white text-[#059669]' : 'bg-[#F1F5F9] text-[#475569]'}`}>
                                        {stats.total}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>

                {/* Bottom Status & Language Switcher */}
                <div className="p-3.5 border-t border-[#E2E8F0] space-y-3 bg-slate-50/50">
                    {/* Live USB Scanner Pill */}
                    <div
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-semibold ${scannerActive
                            ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                            : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                            }`}
                    >
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                            {scannerActive && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#059669] opacity-60" />}
                            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${scannerActive ? 'bg-[#059669]' : 'bg-[#94A3B8]'}`} />
                        </span>
                        <span className="truncate">{scannerActive ? t.scannerConnected : t.scannerPaused}</span>
                    </div>

                    {/* Segmented EN | FR | AR Switcher */}
                    <div className="grid grid-cols-3 bg-slate-200/60 p-0.5 rounded-lg border border-[#E2E8F0]">
                        {['en', 'fr', 'ar'].map((code) => (
                            <button
                                key={code}
                                onClick={() => setSettings((s) => ({ ...s, language: code }))}
                                className={`py-1 rounded-md text-[11px] font-bold uppercase tracking-wide transition-all ${lang === code ? 'bg-white text-[#059669] shadow-xs' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                            >
                                {code}
                            </button>
                        ))}
                    </div>
                </div>
            </aside>

            {/* ================================================================== */}
            {/* MAIN CONTENT SHELL                                                 */}
            {/* ================================================================== */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* Top Bar */}
                <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#E2E8F0] px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
                    <div className="flex items-center gap-3 min-w-0">
                        <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100">
                            <Menu className="w-5 h-5" />
                        </button>
                        <div className="flex items-center gap-2 text-sm min-w-0">
                            <span className="text-slate-400 font-medium hidden sm:inline">{t.appName}</span>
                            <span className="text-slate-300 hidden sm:inline">/</span>
                            <h1 className="font-bold text-[#0F172A] truncate">{currentNav.label}</h1>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        {/* Subtle Keyboard Shortcut Hints */}
                        {activeView === 'scan' && (
                            <div className="hidden xl:flex items-center gap-3 text-[11px] text-slate-500 mr-2">
                                <span className="flex items-center gap-1">
                                    <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-600">/</kbd>
                                    {t.shortcutSearch}
                                </span>
                                <span className="flex items-center gap-1">
                                    <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-600">Esc</kbd>
                                    {t.shortcutClear}
                                </span>
                                {activeProduct && (
                                    <span className="flex items-center gap-1">
                                        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-600">E</kbd>
                                        {t.shortcutEdit}
                                    </span>
                                )}
                            </div>
                        )}

                        {/* Collapsible Simulate Scan Toggle */}
                        {activeView === 'scan' && (
                            <button
                                onClick={() => setSimDockOpen((v) => !v)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${simDockOpen
                                    ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                                    : 'bg-white text-slate-600 border-[#E2E8F0] hover:bg-slate-50'
                                    }`}
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>{t.simDockToggle}</span>
                                {simDockOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                        )}

                        {/* Audio Mute Button */}
                        <button
                            onClick={() => setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }))}
                            className={`p-2 rounded-lg border transition-colors ${settings.audioEnabled
                                ? 'bg-white border-[#E2E8F0] text-[#059669] hover:bg-[#ECFDF5]'
                                : 'bg-slate-50 border-[#E2E8F0] text-slate-400 hover:text-slate-600'
                                }`}
                            title={t.audioLabel}
                        >
                            {settings.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                        </button>
                    </div>
                </header>

                {/* Main Workspace */}
                <main className={`flex-1 p-4 lg:p-8 w-full mx-auto ${activeView === 'scan' ? 'max-w-7xl' : 'max-w-6xl'}`}>
                    {/* ============================================================== */}
                    {/* VIEW 1: SCAN COUNTER                                           */}
                    {/* ============================================================== */}
                    {activeView === 'scan' && (
                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                        <div className={`${basketOpen ? 'xl:col-span-8' : 'xl:col-span-12'} space-y-5 min-w-0`}>
                            {/* Sleek Collapsible Simulate Scan Dock */}
                            {simDockOpen && (
                                <div className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 shadow-xs flex flex-wrap items-center gap-2">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Test:</span>
                                    <button
                                        onClick={() => handleScan('(01)03400930000124(17)270930(10)AUG-26A(21)SN884210')}
                                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                                    >
                                        {t.simGs1Known}
                                    </button>
                                    <button
                                        onClick={() => handleScan('(01)03400930000230(17)270125(10)DLP-25C(21)SN204912')}
                                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                                    >
                                        {t.simGs1NearExp}
                                    </button>
                                    <button
                                        onClick={() => handleScan('6130005559991')}
                                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                                    >
                                        {t.simUnknown}
                                    </button>
                                    <button
                                        onClick={() => handleScan('3401395376706')}
                                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                                    >
                                        {t.simEanPara}
                                    </button>
                                    <button
                                        onClick={() =>
                                            handleScan(
                                                JSON.stringify({
                                                    code: 'QR-DERMA-77',
                                                    name: 'Cicaplast Levres 7.5ml',
                                                    price: 890,
                                                    tags: ['Parapharmacy', 'Skincare'],
                                                    brand: 'La Roche-Posay · Repair Balm',
                                                    stock: 12,
                                                })
                                            )
                                        }
                                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                                    >
                                        {t.simJsonQr}
                                    </button>
                                </div>
                            )}

                            {/* Unified Command / Scan Bar */}
                            <div className="relative">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (manualQuery.trim()) handleScan(manualQuery.trim());
                                    }}
                                    className="relative flex items-center"
                                >
                                    <Search className={`w-5 h-5 text-slate-400 absolute ${isRtl ? 'right-4' : 'left-4'} pointer-events-none`} />
                                    <input
                                        ref={searchInputRef}
                                        type="text"
                                        value={manualQuery}
                                        onFocus={() => {
                                            setInputFocused(true);
                                            setShowDropdown(true);
                                        }}
                                        onBlur={() => {
                                            setInputFocused(false);
                                            setTimeout(() => setShowDropdown(false), 180);
                                        }}
                                        onChange={(e) => {
                                            setManualQuery(e.target.value);
                                            setShowDropdown(true);
                                        }}
                                        placeholder={t.searchPlaceholder}
                                        className={`w-full h-13 bg-white border border-[#E2E8F0] rounded-2xl ${isRtl ? 'pr-12 pl-28' : 'pl-12 pr-28'
                                            } text-sm font-medium text-[#0F172A] placeholder:text-slate-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669] transition-all`}
                                    />
                                    <button
                                        type="submit"
                                        className={`absolute ${isRtl ? 'left-2' : 'right-2'
                                            } px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold shadow-xs transition-colors`}
                                    >
                                        Scan
                                    </button>
                                </form>

                                {/* Live Autocomplete Dropdown */}
                                {showDropdown && manualMatches.length > 0 && (
                                    <div className="absolute top-15 inset-x-0 bg-white border border-[#E2E8F0] rounded-2xl shadow-xl shadow-slate-900/10 z-30 divide-y divide-slate-100 overflow-hidden">
                                        {manualMatches.map((m) => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onMouseDown={() => handleScan(m.code)}
                                                className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 text-left transition-colors"
                                            >
                                                <div className="min-w-0 pr-3">
                                                    <div className="font-semibold text-sm text-[#0F172A] truncate">{m.name}</div>
                                                    <div className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                                                        {m.code} · {m.brand}
                                                    </div>
                                                </div>
                                                <div className="font-bold text-sm tabular-nums text-[#059669] shrink-0">
                                                    {formatPrice(getFinalPrice(m), settings.currency)}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* HERO PRODUCT CARD OR ELEGANT IDLE STATE */}
                            {activeProduct ? (
                                <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
                                    <div className="grid grid-cols-1 lg:grid-cols-12">
                                        {/* Left / Main Clinical Info (8 cols) */}
                                        <div className="lg:col-span-8 p-6 lg:p-7 space-y-6 lg:border-r border-[#E2E8F0]">
                                            {/* Header Badges & Name */}
                                            <div className="space-y-2.5">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${getFormatBadgeStyle(lastParsedScan?.format || activeProduct.format)}`}>
                                                        {lastParsedScan?.format || activeProduct.format}
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                                        {activeProduct.code}
                                                    </span>
                                                    {activeAvailableStock === 0 ? (
                                                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                                                            {t.outOfStockBadge}
                                                        </span>
                                                    ) : activeAvailableStock <= 5 ? (
                                                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white text-[#DC2626] border border-[#DC2626]">
                                                            {t.lowStock}
                                                        </span>
                                                    ) : null}
                                                </div>

                                                <div>
                                                    <h2 className="text-2xl lg:text-[28px] font-extrabold text-[#0F172A] tracking-tight leading-tight">
                                                        {activeProduct.name}
                                                    </h2>
                                                    {activeProduct.brand && (
                                                        <p className="text-sm font-medium text-[#475569] mt-1">{activeProduct.brand}</p>
                                                    )}
                                                </div>

                                                {/* Interactive Tag Chips */}
                                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                    {(activeProduct.tags || []).map((tag) => (
                                                        <span
                                                            key={tag}
                                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${getTagStyle(tag)}`}
                                                        >
                                                            {tag}
                                                            <button onClick={() => removeInlineTag(activeProduct.id, tag)} className="opacity-50 hover:opacity-100">
                                                                <X className="w-3 h-3" />
                                                            </button>
                                                        </span>
                                                    ))}
                                                    {showInlineTag ? (
                                                        <form
                                                            onSubmit={(e) => {
                                                                e.preventDefault();
                                                                addInlineTag(activeProduct.id, inlineTagInput);
                                                            }}
                                                            className="inline-flex"
                                                        >
                                                            <input
                                                                type="text"
                                                                autoFocus
                                                                value={inlineTagInput}
                                                                onChange={(e) => setInlineTagInput(e.target.value)}
                                                                onBlur={() => setShowInlineTag(false)}
                                                                placeholder="Tag name..."
                                                                className="px-2.5 py-0.5 text-xs border border-[#059669] rounded-full w-28 focus:outline-none"
                                                            />
                                                        </form>
                                                    ) : (
                                                        <button
                                                            onClick={() => setShowInlineTag(true)}
                                                            className="px-2.5 py-1 rounded-full text-xs font-semibold border border-dashed border-slate-300 text-slate-500 hover:border-[#059669] hover:text-[#059669] transition-colors"
                                                        >
                                                            {t.addTag}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Scanned GS1 Live Telemetry Strip */}
                                            {lastParsedScan && (lastParsedScan.lot || lastParsedScan.expiry || lastParsedScan.serial) && (
                                                <div className="rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                                                    <span className="font-bold text-[#059669] uppercase tracking-wider flex items-center gap-1.5">
                                                        <Layers className="w-3.5 h-3.5" /> {t.scannedBatch}
                                                    </span>
                                                    {lastParsedScan.lot && (
                                                        <span className="font-mono text-slate-700">
                                                            <span className="text-slate-400 font-sans">{t.lot}:</span> <strong>{lastParsedScan.lot}</strong>
                                                        </span>
                                                    )}
                                                    {lastParsedScan.expiry && (
                                                        <span className="inline-flex items-center gap-1.5 font-mono text-slate-700">
                                                            <span className="text-slate-400 font-sans">{t.expiry}:</span> <strong>{lastParsedScan.expiry}</strong>
                                                            {(() => {
                                                                const info = getExpiryStatus(lastParsedScan.expiry, settings.nearExpiryDays);
                                                                if (info.status === 'expired') {
                                                                    return <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-sans font-bold">{t.expired}</span>;
                                                                }
                                                                if (info.status === 'near') {
                                                                    return <span className="px-1.5 py-0.5 rounded bg-white text-[#DC2626] border border-[#DC2626] font-sans font-bold">{info.days}{t.daysLeft}</span>;
                                                                }
                                                                return <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] font-sans font-bold">{t.valid}</span>;
                                                            })()}
                                                        </span>
                                                    )}
                                                    {lastParsedScan.serial && (
                                                        <span className="font-mono text-slate-600">
                                                            <span className="text-slate-400 font-sans">{t.serial}:</span> {lastParsedScan.serial}
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* FEFO Batch List with -1 / +1 */}
                                            <div className="space-y-2.5">
                                                <div className="flex items-center justify-between">
                                                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.batchesFefo}</h3>
                                                    <div className="flex items-center gap-2 text-xs">
                                                        <span className="text-slate-500">{t.stock}:</span>
                                                        {activeBatches.length > 0 ? (
                                                            <span className="px-2.5 py-0.5 font-bold tabular-nums rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]">
                                                                {activeAvailableStock}
                                                            </span>
                                                        ) : (
                                                            <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-slate-50">
                                                                <button onClick={() => adjustProductStock(activeProduct.id, -1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-200/70 rounded-l-lg">−</button>
                                                                <span className={`px-2.5 py-0.5 font-bold tabular-nums border-x border-[#E2E8F0] ${activeAvailableStock === 0 ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-white text-[#0F172A]'}`}>{activeAvailableStock}</span>
                                                                <button onClick={() => adjustProductStock(activeProduct.id, 1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-200/70 rounded-r-lg">+</button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {activeAvailableStock === 0 ? (
                                                    <div className="px-3.5 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-bold text-[#DC2626]">
                                                        {t.outOfStockBadge}
                                                    </div>
                                                ) : activeBatches.length > 0 ? (
                                                    <div className="space-y-2">
                                                        {activeBatches.map((b) => {
                                                            const exp = getExpiryStatus(b.expiry, settings.nearExpiryDays);
                                                            return (
                                                                <div key={b.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/80 border border-[#E2E8F0] text-xs">
                                                                    <div className="flex items-center gap-3 min-w-0">
                                                                        <span className="font-mono font-bold text-[#0F172A] bg-white px-2 py-0.5 rounded border border-slate-200">
                                                                            {b.lot || 'NO-LOT'}
                                                                        </span>
                                                                        <span className="font-mono text-slate-600">{b.expiry || '—'}</span>
                                                                        {exp.status === 'expired' && (
                                                                            <span className="px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-bold text-[11px]">
                                                                                {t.expired}
                                                                            </span>
                                                                        )}
                                                                        {exp.status === 'near' && (
                                                                            <span className="px-2 py-0.5 rounded-full bg-white text-[#DC2626] border border-[#DC2626] font-bold text-[11px]">
                                                                                {exp.days} {t.daysLeft}
                                                                            </span>
                                                                        )}
                                                                        {exp.status === 'valid' && (
                                                                            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669] font-semibold text-[11px] border border-[#A7F3D0]">
                                                                                {exp.days} {t.daysLeft}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-white shrink-0">
                                                                        <button onClick={() => adjustBatchQty(b.id, activeProduct.id, -1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-100 rounded-l-lg">−</button>
                                                                        <span className="px-2.5 py-0.5 font-bold tabular-nums border-x border-[#E2E8F0]">{b.qty}</span>
                                                                        <button onClick={() => adjustBatchQty(b.id, activeProduct.id, 1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-100 rounded-r-lg">+</button>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ) : (
                                                    <div className="text-xs text-slate-400 italic px-3.5 py-3 rounded-xl bg-slate-50/70 border border-dashed border-[#E2E8F0]">
                                                        No batch records stored yet.
                                                    </div>
                                                )}
                                            </div>

                                            {/* Notes */}
                                            <div className="space-y-1.5">
                                                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.notes}</h3>
                                                <p className="text-sm text-[#475569] bg-slate-50/70 border border-[#E2E8F0] rounded-xl px-4 py-3 leading-relaxed">
                                                    {activeProduct.notes || <span className="text-slate-400 italic">{t.noNotes}</span>}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Right Spotlight Column (4 cols) */}
                                        <div className="lg:col-span-4 p-6 lg:p-7 bg-slate-50/60 flex flex-col justify-between gap-6">
                                            {/* Giant Selling Price Card */}
                                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                        {t.sellingPrice}
                                                    </span>
                                                    {hasCustomOverride(activeProduct) ? (
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                                                            {t.customOverride}
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                                                            {activeProduct.source === 'manual' ? t.manualEntry : t.providerDefault}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="text-4xl xl:text-[44px] font-black tabular-nums tracking-tight text-[#0F172A] leading-none py-1">
                                                    {formatPrice(getFinalPrice(activeProduct), settings.currency)}
                                                </div>

                                                {hasCustomOverride(activeProduct) && (
                                                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                                                        <span className="text-slate-400">{t.providerBase}</span>
                                                        <span className="line-through font-semibold tabular-nums text-slate-400">
                                                            {formatPrice(activeProduct.providerPrice, settings.currency)}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Quick Action Stack */}
                                            <div className="space-y-2.5">
                                                <button
                                                    disabled={activeAvailableStock <= 0}
                                                    onClick={() => addToBasket(activeProduct)}
                                                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                                                        activeAvailableStock <= 0
                                                            ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] cursor-not-allowed'
                                                            : autoAddToBasket
                                                                ? 'bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]'
                                                                : 'bg-[#059669] hover:bg-[#047857] text-white shadow-xs'
                                                    }`}
                                                >
                                                    {activeAvailableStock <= 0 ? (
                                                        <>
                                                            <AlertTriangle className="w-4 h-4 text-[#DC2626]" /> {t.outOfStock}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <ShoppingBag className={`w-4 h-4 ${autoAddToBasket ? 'text-[#059669]' : 'text-white'}`} /> {t.addToBasket}
                                                        </>
                                                    )}
                                                </button>
                                                <button
                                                    onClick={() => setEditModalProduct(activeProduct)}
                                                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                                                        autoAddToBasket
                                                            ? 'bg-[#059669] hover:bg-[#047857] text-white shadow-xs'
                                                            : 'bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]'
                                                    }`}
                                                >
                                                    <Edit3 className="w-4 h-4" /> {t.editProduct}
                                                </button>
                                                <button
                                                    onClick={() => setAddBatchProduct(activeProduct)}
                                                    className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-[#0F172A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                                                >
                                                    <Plus className="w-4 h-4 text-[#059669]" /> {t.addBatchBtn}
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setActiveProductId(null);
                                                        setLastParsedScan(null);
                                                    }}
                                                    className="w-full py-2 px-4 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                                                >
                                                    <X className="w-3.5 h-3.5" /> {t.clearNext}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                /* Elegant Counter-Ready Empty State + KPI Strip */
                                <div className="space-y-5">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
                                            <div>
                                                <div className="text-xs font-semibold text-slate-500">{t.totalProducts}</div>
                                                <div className="text-2xl font-extrabold tabular-nums text-[#0F172A] mt-1">{stats.total}</div>
                                            </div>
                                            <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
                                                <Package className="w-5 h-5" />
                                            </div>
                                        </div>
                                        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
                                            <div>
                                                <div className="text-xs font-semibold text-slate-500">{t.lowStockKpi}</div>
                                                <div className="text-2xl font-extrabold tabular-nums text-[#DC2626] mt-1">{stats.lowStock}</div>
                                            </div>
                                            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center">
                                                <Box className="w-5 h-5" />
                                            </div>
                                        </div>
                                        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
                                            <div>
                                                <div className="text-xs font-semibold text-slate-500">{t.expiringSoon}</div>
                                                <div className="text-2xl font-extrabold tabular-nums text-[#DC2626] mt-1">{stats.expiringSoon + stats.expiredCount}</div>
                                            </div>
                                            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center">
                                                <Calendar className="w-5 h-5" />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center shadow-xs">
                                        <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center mx-auto mb-4">
                                            <ScanBarcode className="w-7 h-7" />
                                        </div>
                                        <h2 className="text-lg font-bold text-[#0F172A]">{t.emptyScanTitle}</h2>
                                        <p className="text-sm text-[#475569] max-w-md mx-auto mt-1.5 leading-relaxed">{t.emptyScanDesc}</p>
                                    </div>
                                </div>
                            )}

                            {/* Recent Scans Strip */}
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5" /> {t.recentScans}
                                </div>
                                {scanHistory.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                        {scanHistory.map((h) => {
                                            const isSale = h.format === 'Sale' || !h.productId;
                                            return isSale ? (
                                                <div
                                                    key={h.id}
                                                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-left"
                                                >
                                                    <div className="min-w-0 pr-2">
                                                        <div className="text-xs font-bold text-[#0F172A] truncate">{h.name}</div>
                                                        <div className="text-[11px] text-[#059669] font-mono mt-0.5">
                                                            {h.format} · {h.timestamp}
                                                        </div>
                                                    </div>
                                                    <div className="text-xs font-extrabold tabular-nums text-[#059669] shrink-0">
                                                        {formatPrice(h.price, settings.currency)}
                                                    </div>
                                                </div>
                                            ) : (
                                                <button
                                                    key={h.id}
                                                    onClick={() => {
                                                        setActiveProductId(h.productId);
                                                        setLastParsedScan(parseScannedCode(h.code));
                                                    }}
                                                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] hover:bg-[#ECFDF5] border border-[#E2E8F0] hover:border-[#A7F3D0] text-left transition-all"
                                                >
                                                    <div className="min-w-0 pr-2">
                                                        <div className="text-xs font-bold text-[#0F172A] truncate">{h.name}</div>
                                                        <div className="text-[11px] text-[#475569] font-mono mt-0.5">
                                                            {h.format} · {h.timestamp}
                                                        </div>
                                                    </div>
                                                    <div className="text-xs font-extrabold tabular-nums text-[#059669] shrink-0">
                                                        {formatPrice(h.price, settings.currency)}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="text-xs text-[#94A3B8] italic">{t.noRecentScans}</p>
                                )}
                            </div>
                        </div>

                        {/* Collapsible / Pinned Counter Basket Panel (auto-mirrors in RTL) */}
                        <aside className={`${basketOpen ? 'xl:col-span-4' : 'xl:col-span-12'} xl:sticky xl:top-20`}>
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
                                {/* Basket Header */}
                                <div className="px-4 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-2 bg-[#F8FAFC]">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <div className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                                            <ShoppingBag className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-sm font-bold text-[#0F172A] truncate">{t.basketTitle}</div>
                                            <div className="text-[11px] text-[#475569] tabular-nums">
                                                {basketUnitCount} {t.itemsLabel}
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setBasketOpen((v) => !v)}
                                        className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors"
                                        aria-label={t.basketTitle}
                                    >
                                        {basketOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                    </button>
                                </div>

                                {basketOpen && (
                                    <div className="p-4 space-y-4">
                                        {/* Auto-Add Toggle */}
                                        <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0]">
                                            <span className="text-xs font-semibold text-[#0F172A]">{t.autoAddToggle}</span>
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={autoAddToBasket}
                                                onClick={() => setAutoAddToBasket((v) => !v)}
                                                className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 ${autoAddToBasket ? 'bg-[#059669]' : 'bg-[#94A3B8]'}`}
                                            >
                                                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${autoAddToBasket ? (isRtl ? '-translate-x-5' : 'translate-x-5') : 'translate-x-0'}`} />
                                            </button>
                                        </div>

                                        {/* Line Items */}
                                        {basket.length > 0 ? (
                                            <div className="space-y-2 max-h-64 overflow-y-auto pe-0.5">
                                                {basket.map((item) => {
                                                    const liveProd = products.find((p) => p.id === item.productId);
                                                    const available = getAvailableStock(liveProd, batches);
                                                    const atMax = item.qty >= available;
                                                    return (
                                                    <div key={item.productId} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <div className="text-xs font-bold text-[#0F172A] truncate">{item.name}</div>
                                                                <div className="flex items-center gap-2 text-[11px] text-[#475569] tabular-nums">
                                                                    <span>{formatPrice(item.unitPrice, settings.currency)}</span>
                                                                    {atMax && (
                                                                        <span className="px-1.5 py-0.2 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-bold text-[10px]">
                                                                            {t.maxAvailable.replace('{count}', String(available))}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <button
                                                                onClick={() => removeBasketItem(item.productId)}
                                                                className="p-1 rounded-md text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors shrink-0"
                                                                aria-label="Remove item"
                                                            >
                                                                <X className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-white">
                                                                <button
                                                                    onClick={() => updateBasketQty(item.productId, -1)}
                                                                    className="px-2 py-0.5 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9] rounded-s-lg"
                                                                >
                                                                    −
                                                                </button>
                                                                <span className="px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#0F172A] border-x border-[#E2E8F0]">
                                                                    {item.qty}
                                                                </span>
                                                                <button
                                                                    disabled={atMax}
                                                                    onClick={() => updateBasketQty(item.productId, 1)}
                                                                    className={`px-2 py-0.5 text-xs font-bold rounded-e-lg transition-colors ${
                                                                        atMax
                                                                            ? 'text-[#94A3B8] cursor-not-allowed bg-[#F1F5F9]'
                                                                            : 'text-[#475569] hover:bg-[#F1F5F9]'
                                                                    }`}
                                                                >
                                                                    +
                                                                </button>
                                                            </div>
                                                            <div className="text-xs font-extrabold tabular-nums text-[#0F172A]">
                                                                {formatPrice(item.unitPrice * item.qty, settings.currency)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="py-7 px-3 text-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC]">
                                                <ShoppingBag className="w-6 h-6 text-[#94A3B8] mx-auto mb-2" />
                                                <p className="text-xs text-[#475569] leading-relaxed">{t.basketEmpty}</p>
                                            </div>
                                        )}

                                        {/* Total */}
                                        <div className="pt-3 border-t border-[#E2E8F0] flex items-baseline justify-between gap-2">
                                            <span className="text-xs font-bold uppercase tracking-wider text-[#475569]">{t.basketTotal}</span>
                                            <span className="text-2xl font-black tabular-nums text-[#0F172A]">
                                                {formatPrice(basketTotal, settings.currency)}
                                            </span>
                                        </div>

                                        {/* Change Calculator */}
                                        <div className="space-y-2.5">
                                            <label className="block text-xs font-semibold text-[#475569]">{t.cashGiven} ({settings.currency})</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={cashGiven}
                                                onFocus={() => setInputFocused(true)}
                                                onBlur={() => setInputFocused(false)}
                                                onChange={(e) => setCashGiven(e.target.value)}
                                                placeholder={t.cashPlaceholder}
                                                className="w-full h-10 px-3 rounded-xl bg-white border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25 transition-all"
                                            />
                                            <div className="grid grid-cols-4 gap-1.5">
                                                {[500, 1000, 2000].map((amt) => (
                                                    <button
                                                        key={amt}
                                                        type="button"
                                                        onClick={() => setCashGiven((prev) => String((Number(prev) || 0) + amt))}
                                                        className="py-1.5 rounded-lg text-[11px] font-bold tabular-nums bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border border-[#E2E8F0] transition-colors"
                                                    >
                                                        +{amt}
                                                    </button>
                                                ))}
                                                <button
                                                    type="button"
                                                    onClick={() => setCashGiven(basketTotal > 0 ? String(basketTotal) : '')}
                                                    className="py-1.5 rounded-lg text-[11px] font-bold bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border border-[#E2E8F0] transition-colors"
                                                >
                                                    {t.exactCash}
                                                </button>
                                            </div>

                                            {basketTotal > 0 && cashGiven !== '' && cashGivenNum >= basketTotal && (
                                                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs">
                                                    <span className="font-bold text-[#059669]">{t.changeDue}</span>
                                                    <span className="text-base font-black tabular-nums text-[#059669]">
                                                        {formatPrice(changeDue, settings.currency)}
                                                    </span>
                                                </div>
                                            )}
                                            {remainingDue > 0 && (
                                                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs">
                                                    <span className="font-bold text-[#DC2626]">{t.remainingDue}</span>
                                                    <span className="text-base font-black tabular-nums text-[#DC2626]">
                                                        {formatPrice(remainingDue, settings.currency)}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Basket Actions */}
                                        <div className="space-y-2 pt-1">
                                            <button
                                                type="button"
                                                disabled={basket.length === 0 || saleBusy || cashInsufficient}
                                                onClick={handleConfirmSale}
                                                className="w-full py-2.5 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-sm font-bold shadow-xs inline-flex items-center justify-center gap-2 transition-colors"
                                            >
                                                <CheckCircle2 className="w-4 h-4" /> {t.confirmSale}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={basket.length === 0 && cashGiven === ''}
                                                onClick={clearBasket}
                                                className="w-full py-2 px-4 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:border-[#DC2626] hover:text-[#B91C1C] disabled:opacity-40 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" /> {t.clearBasket}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </aside>
                        </div>
                    )}

                    {/* ============================================================== */}
                    {/* VIEW 2: INVENTORY                                              */}
                    {/* ============================================================== */}
                    {activeView === 'inventory' && (
                        <div className="space-y-5">
                            {/* KPI Strip */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                {[
                                    { label: t.totalProducts, val: stats.total, color: 'text-[#0F172A]' },
                                    { label: t.customPriced, val: stats.customPriced, color: 'text-[#059669]' },
                                    { label: t.expiringSoon, val: stats.expiringSoon + stats.expiredCount, color: 'text-[#DC2626]' },
                                    { label: t.lowStockKpi, val: stats.lowStock, color: 'text-[#DC2626]' },
                                ].map((kpi, i) => (
                                    <div key={i} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs">
                                        <div className="text-xs font-semibold text-slate-500">{kpi.label}</div>
                                        <div className={`text-2xl font-extrabold tabular-nums mt-1 ${kpi.color}`}>{kpi.val}</div>
                                    </div>
                                ))}
                            </div>

                            {/* Filter & Search Bar */}
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3.5 shadow-xs flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
                                <div className="relative flex-1 max-w-md">
                                    <Search className={`w-4 h-4 text-slate-400 absolute top-3 ${isRtl ? 'right-3.5' : 'left-3.5'}`} />
                                    <input
                                        type="text"
                                        value={invSearch}
                                        onChange={(e) => setInvSearch(e.target.value)}
                                        placeholder={t.searchPlaceholder}
                                        className={`w-full h-10 bg-slate-50 border border-[#E2E8F0] rounded-xl ${isRtl ? 'pr-10 pl-3' : 'pl-10 pr-3'
                                            } text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]`}
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <select
                                        value={invStatusFilter}
                                        onChange={(e) => setInvStatusFilter(e.target.value)}
                                        className="h-10 px-3 rounded-xl bg-slate-50 border border-[#E2E8F0] text-xs font-semibold text-slate-700 focus:outline-none"
                                    >
                                        <option value="all">{t.all}</option>
                                        <option value="custom">{t.customPriceFilter}</option>
                                        <option value="near">{t.nearExpiryFilter}</option>
                                        <option value="expired">{t.expiredFilter}</option>
                                        <option value="low">{t.lowStockFilter}</option>
                                    </select>
                                    <button
                                        onClick={() =>
                                            setQuickAddModal({
                                                parsed: { lookupCode: '', format: 'Manual', altCodes: [], gtin: '', lot: '', expiry: '', serial: '', prefill: null },
                                            })
                                        }
                                        className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                                    >
                                        <Plus className="w-4 h-4" /> {t.addProduct}
                                    </button>
                                </div>
                            </div>

                            {/* Tag Filter Pills */}
                            {allTags.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    <button
                                        onClick={() => setInvTagFilter('')}
                                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${!invTagFilter ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-white text-slate-600 border-[#E2E8F0] hover:border-slate-400'
                                            }`}
                                    >
                                        {t.all}
                                    </button>
                                    {allTags.map((tag) => (
                                        <button
                                            key={tag}
                                            onClick={() => setInvTagFilter(invTagFilter === tag ? '' : tag)}
                                            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${invTagFilter === tag ? 'bg-[#ECFDF5] text-[#059669] border-[#059669]' : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#059669] hover:text-[#059669]'
                                                }`}
                                        >
                                            {tag}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {/* Spacious Data Table */}
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-left">
                                        <thead className="bg-slate-50/80 border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                            <tr>
                                                <th className="px-5 py-3.5">{t.colProduct}</th>
                                                <th className="px-4 py-3.5">{t.colCode}</th>
                                                <th className="px-4 py-3.5">{t.colTags}</th>
                                                <th className="px-4 py-3.5 text-right">{t.colProviderPrice}</th>
                                                <th className="px-4 py-3.5 text-right">{t.colFinalPrice}</th>
                                                <th className="px-4 py-3.5 text-center">{t.colStock}</th>
                                                <th className="px-4 py-3.5">{t.colExpiry}</th>
                                                <th className="px-5 py-3.5 text-right">{t.colActions}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {filteredInventory.map((p) => {
                                                const activeB = getActiveProductBatches(p.id, batches);
                                                const avail = getAvailableStock(p, batches);
                                                const earliest = avail > 0 ? activeB.map((b) => b.expiry).filter(Boolean)[0] : '';
                                                const exp = getExpiryStatus(earliest, settings.nearExpiryDays);
                                                return (
                                                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                                                        <td className="px-5 py-3.5">
                                                            <div className="font-semibold text-[#0F172A]">{p.name}</div>
                                                            <div className="text-xs text-slate-500 truncate max-w-[260px]">{p.brand}</div>
                                                            {avail > 0 && activeB.length > 0 && (
                                                                <div className="flex flex-wrap gap-1.5 mt-2">
                                                                    {activeB.map((b) => {
                                                                        const bExp = getExpiryStatus(b.expiry, settings.nearExpiryDays);
                                                                        const pillStyle =
                                                                            bExp.status === 'expired'
                                                                                ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                                                                                : bExp.status === 'near'
                                                                                    ? 'bg-white text-[#DC2626] border-[#DC2626]'
                                                                                    : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';
                                                                        return (
                                                                            <span
                                                                                key={b.id}
                                                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono border ${pillStyle}`}
                                                                            >
                                                                                {b.lot && <span className="font-bold">{b.lot}</span>}
                                                                                {b.lot && b.expiry && <span>·</span>}
                                                                                {b.expiry && <span>{t.expPrefix} {b.expiry}</span>}
                                                                                {(b.lot || b.expiry) && <span>·</span>}
                                                                                <span className="font-bold tabular-nums">{b.qty} {t.pcsUnit}</span>
                                                                            </span>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3.5">
                                                            <div className="font-mono text-xs text-slate-700">{p.code}</div>
                                                            <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${getFormatBadgeStyle(p.format)}`}>
                                                                {p.format}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3.5">
                                                            <div className="flex flex-wrap gap-1 max-w-[180px]">
                                                                {(p.tags || []).map((tag) => (
                                                                    <span key={tag} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getTagStyle(tag)}`}>
                                                                        {tag}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3.5 text-right tabular-nums text-slate-400 text-xs">
                                                            {formatPrice(p.providerPrice, settings.currency)}
                                                        </td>
                                                        <td className="px-4 py-3.5 text-right">
                                                            <div className="font-bold tabular-nums text-[#0F172A]">
                                                                {formatPrice(getFinalPrice(p), settings.currency)}
                                                            </div>
                                                            {hasCustomOverride(p) && (
                                                                <span className="text-[10px] font-bold text-[#059669]">{t.customOverride}</span>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3.5 text-center">
                                                            {avail === 0 ? (
                                                                <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                                                                    {t.outOfStockBadge}
                                                                </span>
                                                            ) : (
                                                                <span className="inline-block px-2 py-0.5 rounded-md text-xs font-bold tabular-nums bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]">
                                                                    {avail}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3.5 text-xs font-mono">
                                                            {earliest ? (
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-slate-700">{earliest}</span>
                                                                    {exp.status === 'expired' && <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-sans font-bold text-[10px]">{t.expired}</span>}
                                                                    {exp.status === 'near' && <span className="px-1.5 py-0.5 rounded bg-white text-[#DC2626] border border-[#DC2626] font-sans font-bold text-[10px]">{exp.days}d</span>}
                                                                </div>
                                                            ) : (
                                                                <span className="text-slate-300">—</span>
                                                            )}
                                                        </td>
                                                        <td className="px-5 py-3.5 text-right">
                                                            <div className="inline-flex items-center gap-1">
                                                                <button
                                                                    onClick={() => {
                                                                        setActiveProductId(p.id);
                                                                        setLastParsedScan(parseScannedCode(p.code));
                                                                        setActiveView('scan');
                                                                    }}
                                                                    className="p-1.5 rounded-lg text-slate-400 hover:bg-[#ECFDF5] hover:text-[#059669] transition-colors"
                                                                    title="Open in Scan Counter"
                                                                >
                                                                    <ScanBarcode className="w-4 h-4" />
                                                                </button>
                                                                <button onClick={() => setEditModalProduct(p)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0F172A] transition-colors">
                                                                    <Edit3 className="w-4 h-4" />
                                                                </button>
                                                                <button onClick={() => deleteProduct(p)} className="p-1.5 rounded-lg text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors">
                                                                    <Trash2 className="w-4 h-4" />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                            {filteredInventory.length === 0 && (
                                                <tr>
                                                    <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-400">
                                                        {t.noProductsFound}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ============================================================== */}
                    {/* VIEW 3: SUPPLIER CSV IMPORT (Step-by-Step Wizard Feel)         */}
                    {/* ============================================================== */}
                    {activeView === 'import' && (
                        <div className="space-y-5">
                            {/* Step Indicator */}
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2 sm:gap-4 text-xs font-bold">
                                    <span className="px-3 py-1 rounded-full bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">{t.step1}</span>
                                    <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                                    <span className={`px-3 py-1 rounded-full border ${csvData ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>{t.step2}</span>
                                    <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                                    <span className={`px-3 py-1 rounded-full border ${dryRunSummary.ready ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>{t.step3}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => loadCsvText(SAMPLE_WHOLESALER_CSV, 'wholesaler-alpha-demo.csv')}
                                        className="px-3 py-1.5 rounded-lg bg-[#ECFDF5] hover:bg-[#ECFDF5] text-[#059669] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                                    >
                                        <FileSpreadsheet className="w-3.5 h-3.5" /> {t.loadSampleCsv}
                                    </button>
                                    <button
                                        onClick={() => downloadFile('\uFEFF' + SAMPLE_WHOLESALER_CSV, 'sample-wholesaler.csv', 'text/csv;charset=utf-8;')}
                                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5"
                                    >
                                        <Download className="w-3.5 h-3.5" /> {t.downloadSampleCsv}
                                    </button>
                                </div>
                            </div>

                            {/* Upload Dropzone */}
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
                                <h2 className="text-base font-bold text-[#0F172A]">{t.importTitle}</h2>
                                <p className="text-xs text-[#475569] mt-1">{t.importSub}</p>
                                <label
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        setIsDraggingImport(true);
                                    }}
                                    onDragLeave={() => setIsDraggingImport(false)}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        setIsDraggingImport(false);
                                        const file = e.dataTransfer?.files?.[0];
                                        if (file) handleImportFile(file);
                                    }}
                                    className={`mt-4 flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-8 cursor-pointer transition-colors ${
                                        isDraggingImport
                                            ? 'border-[#059669] bg-[#ECFDF5]'
                                            : 'border-[#94A3B8] hover:border-[#059669] bg-[#F1F5F9]'
                                    }`}
                                >
                                    <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center mb-2.5">
                                        <Upload className="w-5 h-5" />
                                    </div>
                                    <span className="text-sm font-semibold text-[#0F172A]">{csvRawName || t.dropCsv}</span>
                                    <span className="text-xs text-[#475569] mt-1">Excel (.xlsx, .xls), CSV, TSV (UTF-8)</span>
                                    <input
                                        type="file"
                                        accept=".xlsx,.xls,.csv,.tsv,.txt"
                                        className="hidden"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) handleImportFile(file);
                                            e.target.value = '';
                                        }}
                                    />
                                </label>
                            </div>

                            {csvData && (
                                <>
                                    {/* Live 5-Row Preview */}
                                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                                            <h3 className="text-sm font-bold text-[#0F172A]">{t.previewRows}</h3>
                                            <div className="flex flex-wrap items-center gap-3">
                                                {csvData.sheetNames && csvData.sheetNames.length > 1 && (
                                                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#475569]">
                                                        <span>{t.sheetLabel}:</span>
                                                        <select
                                                            value={csvData.activeSheet}
                                                            onChange={(e) => handleSheetChange(e.target.value)}
                                                            className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25"
                                                        >
                                                            {csvData.sheetNames.map((sn) => (
                                                                <option key={sn} value={sn}>{sn}</option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                )}
                                                <span className="text-xs font-mono text-[#475569]">
                                                    {csvData.rows.length} rows · {csvData.delimiter ? `delimiter "${csvData.delimiter === '\t' ? 'TAB' : csvData.delimiter}"` : (csvData.activeSheet || 'Excel')}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                                            <table className="w-full text-xs text-left">
                                                <thead className="bg-slate-50 border-b border-[#E2E8F0]">
                                                    <tr>
                                                        {csvData.headers.map((h, i) => (
                                                            <th key={i} className="px-3 py-2 font-bold text-slate-600 whitespace-nowrap">{h}</th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {csvData.rows.slice(0, 5).map((r, rIdx) => (
                                                        <tr key={rIdx}>
                                                            {csvData.headers.map((_, cIdx) => (
                                                                <td key={cIdx} className="px-3 py-2 text-slate-700 whitespace-nowrap">{r[cIdx] || ''}</td>
                                                            ))}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>

                                    {/* Column Mapper & Dry-Run */}
                                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-5">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <h3 className="text-sm font-bold text-[#0F172A]">{t.mapColumns}</h3>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {providerMappings.length > 0 && (
                                                    <select
                                                        defaultValue=""
                                                        onChange={(e) => {
                                                            const found = providerMappings.find((m) => m.id === e.target.value);
                                                            if (found) setColMapping(found.mapping);
                                                        }}
                                                        className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs bg-slate-50"
                                                    >
                                                        <option value="">{t.loadProfile}</option>
                                                        {providerMappings.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                                                    </select>
                                                )}
                                                <input
                                                    type="text"
                                                    value={supplierProfileName}
                                                    onChange={(e) => setSupplierProfileName(e.target.value)}
                                                    placeholder={t.supplierNamePlaceholder}
                                                    className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs w-48"
                                                />
                                                <button
                                                    onClick={() => {
                                                        if (!supplierProfileName.trim()) return;
                                                        setProviderMappings((prev) => [{ id: `pm-${Date.now()}`, name: supplierProfileName.trim(), mapping: colMapping }, ...prev]);
                                                        setSupplierProfileName('');
                                                        showToast('Supplier profile saved');
                                                    }}
                                                    className="h-8 px-3 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800"
                                                >
                                                    {t.saveProfile}
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                            {[
                                                { key: 'code', label: 'Code / GTIN', req: true },
                                                { key: 'name', label: 'Product Name', req: true },
                                                { key: 'price', label: 'Provider Price', req: true },
                                                { key: 'brand', label: 'Brand / Form', req: false },
                                                { key: 'tags', label: 'Tags', req: false },
                                                { key: 'lot', label: 'Lot', req: false },
                                                { key: 'expiry', label: 'Expiry', req: false },
                                                { key: 'stock', label: 'Stock', req: false },
                                            ].map((f) => (
                                                <div key={f.key}>
                                                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                                                        {f.label}{' '}
                                                        <span className={f.req ? 'text-[#DC2626]' : 'text-slate-400 font-normal'}>
                                                            ({f.req ? t.required : t.optional})
                                                        </span>
                                                    </label>
                                                    <select
                                                        value={colMapping[f.key]}
                                                        onChange={(e) => setColMapping((prev) => ({ ...prev, [f.key]: e.target.value }))}
                                                        className="w-full h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#059669]/25"
                                                    >
                                                        <option value="">{t.ignoreColumn}</option>
                                                        {csvData.headers.map((h, i) => <option key={i} value={String(i)}>{h}</option>)}
                                                    </select>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Dry-Run Diff Card */}
                                        <div className="bg-slate-50 border border-[#E2E8F0] rounded-2xl p-4 space-y-3.5">
                                            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">{t.dryRunTitle}</div>
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                                    <div className="text-2xl font-extrabold tabular-nums text-[#059669]">{dryRunSummary.newCount}</div>
                                                    <div className="text-[11px] text-slate-500 font-medium">{t.newToAdd}</div>
                                                </div>
                                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                                    <div className="text-2xl font-extrabold tabular-nums text-[#0F172A]">{dryRunSummary.updateCount}</div>
                                                    <div className="text-[11px] text-slate-500 font-medium">{t.pricesToUpdate}</div>
                                                </div>
                                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                                    <div className="text-2xl font-extrabold tabular-nums text-[#059669]">{dryRunSummary.customPreserved}</div>
                                                    <div className="text-[11px] text-slate-500 font-medium">{t.customPreserved}</div>
                                                </div>
                                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                                    <div className="text-2xl font-extrabold tabular-nums text-slate-400">{dryRunSummary.invalidCount}</div>
                                                    <div className="text-[11px] text-slate-500 font-medium">{t.invalidRows}</div>
                                                </div>
                                            </div>
                                            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={updateExistingNames}
                                                    onChange={(e) => setUpdateExistingNames(e.target.checked)}
                                                    className="rounded border-slate-300 text-[#059669]"
                                                />
                                                {t.updateNamesCheck}
                                            </label>
                                            <button
                                                disabled={!dryRunSummary.ready}
                                                onClick={executeCsvImport}
                                                className="px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                                            >
                                                <CheckCircle2 className="w-4 h-4" /> {t.runImport}
                                            </button>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {/* ============================================================== */}
                    {/* VIEW 4: SETTINGS & BACKUP                                      */}
                    {/* ============================================================== */}
                    {activeView === 'settings' && (
                        <div className="space-y-5 max-w-3xl">
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-5">
                                <h2 className="text-base font-bold text-[#0F172A]">{t.settingsTitle}</h2>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t.currency}</label>
                                        <select
                                            value={settings.currency}
                                            onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}
                                            className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-semibold"
                                        >
                                            <option value="DA">DA</option>
                                            <option value="DZD">DZD</option>
                                            <option value="€">€</option>
                                            <option value="$">$</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t.thresholdLabel}</label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={365}
                                            value={settings.nearExpiryDays}
                                            onChange={(e) => setSettings((s) => ({ ...s, nearExpiryDays: Number(e.target.value) || 90 }))}
                                            className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-semibold tabular-nums"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <div className="flex justify-between items-center mb-1.5">
                                        <label className="text-xs font-semibold text-slate-600">{t.maxDelayLabel}</label>
                                        <span className="text-xs font-mono font-bold text-[#059669]">{settings.maxDelayMs} ms</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={20}
                                        max={150}
                                        step={5}
                                        value={settings.maxDelayMs}
                                        onChange={(e) => setSettings((s) => ({ ...s, maxDelayMs: Number(e.target.value) }))}
                                        className="w-full accent-[#059669]"
                                    />
                                </div>

                                <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                                    <div>
                                        <div className="text-sm font-bold text-[#0F172A]">{t.azertyLabel}</div>
                                        <div className="text-xs text-slate-500 mt-0.5">{t.azertyHint}</div>
                                    </div>
                                    <button
                                        onClick={() => setSettings((s) => ({ ...s, azertyFix: !s.azertyFix }))}
                                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${settings.azertyFix ? 'bg-[#059669]' : 'bg-slate-300'}`}
                                    >
                                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.azertyFix ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>

                                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                                    <div className="text-sm font-bold text-[#0F172A]">{t.audioLabel}</div>
                                    <button
                                        onClick={() => setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }))}
                                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${settings.audioEnabled ? 'bg-[#059669]' : 'bg-slate-300'}`}
                                    >
                                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.audioEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>
                            </div>

                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4">
                                <h2 className="text-base font-bold text-[#0F172A]">{t.dataPortability}</h2>
                                <div className="p-4 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="text-xs text-slate-600">
                                            <span className="font-semibold text-[#0F172A]">{t.backupFolderLabel}</span>{' '}
                                            {backupDir && <span className="font-mono text-[11px] text-slate-500 break-all">{backupDir}</span>}
                                        </div>
                                        {backupDir && (
                                            <button
                                                onClick={() => getPharmaApi().openBackupDir()}
                                                className="text-[11px] font-bold text-[#059669] hover:underline"
                                            >
                                                {t.openBackupFolder}
                                            </button>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-2.5">
                                        <button
                                            disabled={backupBusy}
                                            onClick={handleBackupNow}
                                            className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                                        >
                                            <ShieldCheck className="w-4 h-4" /> {t.backupNow}
                                        </button>
                                        <button
                                            disabled={backupBusy}
                                            onClick={handleRestoreBackup}
                                            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2 transition-colors"
                                        >
                                            <RotateCcw className="w-4 h-4" /> {t.restoreBackup}
                                        </button>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-3">
                                    <button onClick={exportFullBackup} className="px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs">
                                        <Download className="w-4 h-4" /> {t.exportBackup}
                                    </button>
                                    <label className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                                        <Upload className="w-4 h-4" /> {t.importBackup}
                                        <input
                                            type="file"
                                            accept=".json"
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (!file) return;
                                                const reader = new FileReader();
                                                reader.onload = (ev) => {
                                                    try {
                                                        const data = JSON.parse(String(ev.target?.result || '{}'));
                                                        if (Array.isArray(data.products)) setProducts(data.products);
                                                        if (Array.isArray(data.batches)) setBatches(data.batches);
                                                        if (Array.isArray(data.providerMappings)) setProviderMappings(data.providerMappings);
                                                        if (data.settings) setSettings((s) => ({ ...s, ...data.settings }));
                                                        setIsDemoData(false);
                                                        showToast('Backup restored successfully');
                                                    } catch {
                                                        showToast('Invalid JSON backup', 'error');
                                                    }
                                                };
                                                reader.readAsText(file);
                                            }}
                                        />
                                    </label>
                                    <button onClick={exportInventoryCsv} className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2">
                                        <FileSpreadsheet className="w-4 h-4" /> {t.exportCsv}
                                    </button>
                                </div>

                                <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap gap-3">
                                    <button
                                        onClick={() =>
                                            setConfirmDialog({
                                                title: t.resetDemo,
                                                message: 'Restore the Algerian pharmacy demo catalog and batches?',
                                                danger: false,
                                                onConfirm: () => {
                                                    setProducts(SEED_PRODUCTS);
                                                    setBatches(SEED_BATCHES);
                                                    setScanHistory([]);
                                                    setIsDemoData(true);
                                                    setConfirmDialog(null);
                                                    showToast('Demo data restored');
                                                },
                                            })
                                        }
                                        className="px-4 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#DC2626] hover:text-[#B91C1C] transition-colors"
                                    >
                                        <RotateCcw className="w-3.5 h-3.5" /> {t.resetDemo}
                                    </button>
                                    <button
                                        onClick={() =>
                                            setConfirmDialog({
                                                title: t.clearAll,
                                                message: 'Delete ALL products, batches, and history from local storage?',
                                                danger: true,
                                                onConfirm: () => {
                                                    setProducts([]);
                                                    setBatches([]);
                                                    setScanHistory([]);
                                                    setActiveProductId(null);
                                                    setIsDemoData(false);
                                                    setConfirmDialog(null);
                                                    showToast('All local data cleared', 'info');
                                                },
                                            })
                                        }
                                        className="px-4 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#DC2626] hover:text-[#B91C1C] transition-colors"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" /> {t.clearAll}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </main>
            </div>

            {/* ================================================================== */}
            {/* MODALS                                                             */}
            {/* ================================================================== */}
            {quickAddModal && (
                <QuickAddModal parsed={quickAddModal.parsed} currency={settings.currency} t={t} onClose={() => setQuickAddModal(null)} onSave={saveQuickAdd} />
            )}
            {editModalProduct && (
                <EditProductModal
                    product={editModalProduct}
                    batches={batches.filter((b) => b.productId === editModalProduct.id)}
                    currency={settings.currency}
                    t={t}
                    onClose={() => setEditModalProduct(null)}
                    onSave={saveEditedProduct}
                />
            )}
            {addBatchProduct && (
                <AddBatchModal product={addBatchProduct} t={t} onClose={() => setAddBatchProduct(null)} onSave={saveSingleBatch} />
            )}

            {/* Confirmation Dialog */}
            {confirmDialog && (
                <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-sm w-full p-6 space-y-4">
                        <h3 className="text-base font-bold text-[#0F172A]">{confirmDialog.title}</h3>
                        <p className="text-sm text-[#475569]">{confirmDialog.message}</p>
                        <div className="flex justify-end gap-2 pt-2">
                            <button onClick={() => setConfirmDialog(null)} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100">{t.cancel}</button>
                            <button
                                onClick={confirmDialog.onConfirm}
                                className={`px-4 py-2 rounded-lg text-xs font-bold text-white ${confirmDialog.danger ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#059669] hover:bg-[#047857]'}`}
                            >
                                {t.confirmAction}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toast */}
            {toast && (
                <div className={`fixed bottom-5 right-5 z-50 text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 ${
                    toast.type === 'error'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                        : 'bg-[#0F172A] text-white'
                }`}>
                    {toast.type === 'error' ? (
                        <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
                    ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#A7F3D0]" />
                    )}
                    <span>{toast.msg}</span>
                </div>
            )}
        </div>
    );
}

// ============================================================================
// SUB-COMPONENTS: QUICK-ADD, EDIT PRODUCT, ADD BATCH MODALS
// ============================================================================
function QuickAddModal({ parsed, currency, t, onClose, onSave }) {
    const pre = parsed?.prefill || {};
    const initialStock = Math.max(0, Math.floor(Number(pre.stock ?? 1) || 0));
    const [form, setForm] = useState({
        code: parsed?.lookupCode || '',
        name: pre.name || '',
        price: pre.price || '',
        brand: pre.brand || '',
        tags: pre.tags || '',
        stock: String(initialStock),
        notes: pre.notes || '',
    });
    const [localBatches, setLocalBatches] = useState(() =>
        parsed?.lot || parsed?.expiry
            ? [{ id: `b-${Date.now()}`, lot: parsed?.lot || '', expiry: parsed?.expiry || '', serial: parsed?.serial || '', qty: Math.max(1, initialStock) }]
            : []
    );
    const hasBatches = localBatches.length > 0;
    const computedTotalStock = hasBatches
        ? localBatches.reduce((sum, b) => sum + Math.max(0, Math.floor(Number(b.qty) || 0)), 0)
        : Math.max(0, Math.floor(Number(form.stock) || 0));
    const nameRef = useRef(null);
    useEffect(() => { setTimeout(() => nameRef.current?.focus(), 60); }, []);

    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (!form.code.trim() || !form.name.trim() || form.price === '') return;
                    onSave({ ...form, stock: String(computedTotalStock) }, localBatches);
                }}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            >
                <div className="px-6 py-4 bg-slate-50 border-b border-[#E2E8F0] flex items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-sm text-[#0F172A]">{t.quickAddTitle}</h3>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F1F5F9] border border-[#E2E8F0] text-[#334155]">
                                {parsed?.format || 'Manual'}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{t.quickAddSub}</p>
                    </div>
                    <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
                </div>

                <div className="p-6 overflow-y-auto space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.codeGtin} *</label>
                            <input type="text" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] font-mono text-sm bg-slate-50" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.productName} *</label>
                            <input ref={nameRef} type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Ibuprofen 400mg Tabs" className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.sellingPrice} ({currency}) *</label>
                            <input type="number" step="0.01" min="0" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.stock}</label>
                            <input
                                type="number"
                                min={0}
                                step={1}
                                readOnly={hasBatches}
                                value={hasBatches ? String(computedTotalStock) : form.stock}
                                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                                className={`w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums ${hasBatches ? 'bg-[#F1F5F9] text-[#475569] font-bold cursor-not-allowed' : 'bg-white'}`}
                            />
                            {hasBatches && <p className="text-[11px] text-[#475569] mt-1">{t.autoCalcBatches}</p>}
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.tagsComma}</label>
                            <input type="text" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="OTC, Pain Relief" className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.brandForm}</label>
                            <input type="text" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Lab · 20 Tabs" className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                    </div>

                    <div className="border-t border-[#E2E8F0] pt-4 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.batchesFefo}</span>
                            <button
                                type="button"
                                onClick={() => setLocalBatches((prev) => [...prev, { id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, lot: '', expiry: '', serial: '', qty: 1 }])}
                                className="text-xs font-bold text-[#059669] hover:underline"
                            >
                                + {t.addBatchBtn}
                            </button>
                        </div>
                        {localBatches.map((b, i) => (
                            <div key={b.id} className="grid grid-cols-12 gap-2 items-center">
                                <input type="text" placeholder={t.lot} value={b.lot} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, lot: e.target.value } : x)))} className="col-span-4 h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="date" value={b.expiry} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, expiry: e.target.value } : x)))} className="col-span-4 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="number" min={1} step={1} required placeholder={t.qtyLabel} value={b.qty} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, qty: e.target.value } : x)))} className="col-span-3 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-bold tabular-nums" />
                                <button type="button" onClick={() => setLocalBatches((prev) => prev.filter((_, idx) => idx !== i))} className="col-span-1 text-[#94A3B8] hover:text-[#DC2626] flex justify-center">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="px-6 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70">{t.cancel}</button>
                    <button type="submit" className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold shadow-xs">{t.saveProduct}</button>
                </div>
            </form>
        </div>
    );
}

function AddBatchModal({ product, t, onClose, onSave }) {
    const [form, setForm] = useState({ lot: '', expiry: '', serial: '', qty: '10' });
    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    onSave(product, form);
                }}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-md w-full overflow-hidden"
            >
                <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                    <h3 className="font-bold text-sm text-[#0F172A]">{t.addBatchBtn} — {product.name}</h3>
                    <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
                </div>
                <div className="p-5 grid grid-cols-2 gap-3">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.lot}</label>
                        <input type="text" required value={form.lot} onChange={(e) => setForm({ ...form, lot: e.target.value })} placeholder="LOT-26A" className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-mono" />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.expiry}</label>
                        <input type="date" required value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-mono" />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.initialStock}</label>
                        <input type="number" min={1} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums" />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.serial}</label>
                        <input type="text" value={form.serial} onChange={(e) => setForm({ ...form, serial: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-mono" />
                    </div>
                </div>
                <div className="px-5 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70">{t.cancel}</button>
                    <button type="submit" className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold">{t.saveProduct}</button>
                </div>
            </form>
        </div>
    );
}

function EditProductModal({ product, batches, currency, t, onClose, onSave }) {
    const [form, setForm] = useState({
        ...product,
        tagsText: (product.tags || []).join(', '),
        customPriceInput: product.customPrice !== null && product.customPrice !== undefined ? String(product.customPrice) : '',
    });
    const [localBatches, setLocalBatches] = useState(batches);
    const hasBatches = localBatches.length > 0;
    const computedTotalStock = hasBatches
        ? localBatches.reduce((sum, b) => sum + Math.max(0, Math.floor(Number(b.qty) || 0)), 0)
        : Math.max(0, Math.floor(Number(form.stock) || 0));

    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    onSave(
                        {
                            ...product,
                            name: form.name.trim(),
                            brand: form.brand.trim(),
                            providerPrice: Number(form.providerPrice) || 0,
                            customPrice: form.customPriceInput.trim() === '' ? null : Number(form.customPriceInput),
                            stock: computedTotalStock,
                            tags: form.tagsText.split(',').map((s) => s.trim()).filter(Boolean),
                            notes: form.notes.trim(),
                        },
                        localBatches
                    );
                }}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            >
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                    <h3 className="font-bold text-sm text-[#0F172A]">{t.editProductTitle}</h3>
                    <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
                </div>

                <div className="p-6 overflow-y-auto space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.productName}</label>
                            <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.brandForm}</label>
                            <input type="text" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.stock}</label>
                            <input
                                type="number"
                                min={0}
                                step={1}
                                readOnly={hasBatches}
                                value={hasBatches ? String(computedTotalStock) : form.stock}
                                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                                className={`w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums ${hasBatches ? 'bg-[#F1F5F9] text-[#475569] font-bold cursor-not-allowed' : 'bg-white'}`}
                            />
                            {hasBatches && <p className="text-[11px] text-[#475569] mt-1">{t.autoCalcBatches}</p>}
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.providerBase} ({currency})</label>
                            <input type="number" step="0.01" value={form.providerPrice} onChange={(e) => setForm({ ...form, providerPrice: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums" />
                        </div>
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-bold text-[#059669]">{t.customOverride} ({currency})</label>
                                {form.customPriceInput !== '' && (
                                    <button type="button" onClick={() => setForm({ ...form, customPriceInput: '' })} className="text-[10px] font-bold text-slate-400 hover:text-[#DC2626]">
                                        {t.resetToProvider}
                                    </button>
                                )}
                            </div>
                            <input type="number" step="0.01" value={form.customPriceInput} onChange={(e) => setForm({ ...form, customPriceInput: e.target.value })} placeholder={`Default: ${form.providerPrice}`} className="w-full h-10 px-3 rounded-xl border border-[#059669] text-sm font-bold tabular-nums bg-[#ECFDF5]" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.tagsComma}</label>
                            <input type="text" value={form.tagsText} onChange={(e) => setForm({ ...form, tagsText: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.notes}</label>
                            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                    </div>

                    <div className="border-t border-[#E2E8F0] pt-4 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.batchesFefo}</span>
                            <button
                                type="button"
                                onClick={() => setLocalBatches((prev) => [...prev, { id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, productId: product.id, lot: '', expiry: '', serial: '', qty: 1 }])}
                                className="text-xs font-bold text-[#059669] hover:underline"
                            >
                                + {t.addBatchBtn}
                            </button>
                        </div>
                        {localBatches.map((b, i) => (
                            <div key={b.id} className="grid grid-cols-12 gap-2 items-center">
                                <input type="text" placeholder={t.lot} value={b.lot} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, lot: e.target.value } : x)))} className="col-span-4 h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="date" value={b.expiry} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, expiry: e.target.value } : x)))} className="col-span-4 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="number" min={1} step={1} required placeholder={t.qtyLabel} value={b.qty} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, qty: e.target.value } : x)))} className="col-span-3 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-bold tabular-nums" />
                                <button type="button" onClick={() => setLocalBatches((prev) => prev.filter((_, idx) => idx !== i))} className="col-span-1 text-[#94A3B8] hover:text-[#DC2626] flex justify-center">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="px-6 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70">{t.cancel}</button>
                    <button type="submit" className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold shadow-xs">{t.saveProduct}</button>
                </div>
            </form>
        </div>
    );
}