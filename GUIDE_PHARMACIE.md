# Guide de Mise en Service — PharmaScan POS (Version 1.0.0)

Ce guide pratique accompagne l'installation, la sécurisation, la sauvegarde et la configuration en réseau local (1 ou 2 PC) de **PharmaScan POS** pour le comptoir de pharmacie. L'application fonctionne **100 % hors ligne** sans abonnement ni serveur externe.

---

## 1. Installation sur Windows

1. Copiez le fichier d'installation **`PharmaScan POS Setup 1.0.0.exe`** sur le PC (Windows 10 / 11 64 bits).
2. Double-cliquez sur le fichier pour lancer l'assistant d'installation :
   - Choisissez le dossier d'installation (vous pouvez garder le dossier proposé par défaut).
   - Les raccourcis **Bureau** et **Menu Démarrer** (« **PharmaScan POS** ») sont créés automatiquement.
3. **Mises à jour et réinstallation sans perte de données** :
   - La base de données SQLite (`pharmascan.db`) et la configuration locale du poste (`machine-config.json`) sont enregistrées dans le dossier utilisateur Windows (`AppData\Roaming\`), **en dehors** du dossier programme.
   - Désinstaller ou réinstaller l'application pour une mise à jour **conserve** l'intégralité de vos produits, lots, ventes, profils fournisseurs et réglages (`deleteAppDataOnUninstall: false`).
   - Par prudence, effectuez toujours une sauvegarde manuelle avant toute opération importante ou réinstallation majeure.

> **Installation propre (production)** : au premier lancement sur un nouveau PC, le catalogue démarre vide (aucune donnée de démonstration n'est ajoutée dans la version installée).

---

## 2. Premier démarrage & Code PIN Propriétaire

Dès le premier lancement, ouvrez **Paramètres → Sécurité Propriétaire (PIN Anti-Vol)** pour protéger le comptoir :

1. Saisissez un **code PIN de 4 à 6 chiffres** dans **Nouveau PIN** et **Confirmer le PIN**, puis cliquez sur **Définir le PIN**.
2. Choisissez la durée de **Verrouillage Automatique** (5, 10, 15 ou 30 minutes d'inactivité, ou *Verrouillage manuel uniquement*).
3. **Rôle du PIN** :
   - Lorsque le **Comptoir Verrouillé** est actif, le personnel peut **scanner, vérifier les prix et encaisser normalement**.
   - Toute action sensible demande le PIN : ajout/modification/suppression de produit ou de lot, ajustement de stock, import Excel/CSV, changement de devise ou du délai scanner, consultation des **Rapports & Stats**, sauvegardes/restaurations, export CSV/JSON et configuration réseau.
   - Pensez à cliquer sur **Verrouiller** dans la barre supérieure lorsque vous quittez le comptoir.
4. **Attention** : 5 tentatives erronées déclenchent un blocage temporaire de 30 secondes. Conservez votre PIN en lieu sûr (note papier dans le bureau du titulaire).

---

## 3. Configuration et test du Scanner USB 2D

Branchez votre scanner code-barres / 2D USB (mode clavier HID). Aucun pilote spécial n'est requis.

1. Depuis **Comptoir Scan**, vérifiez en bas de la barre latérale gauche que le voyant affiche **Scanner USB Prêt**.
   - *Astuce* : ne cliquez pas dans la barre de recherche avant de scanner — l'application capture le scan automatiquement. Utilisez `/` pour rechercher manuellement, `Échap` pour effacer la fiche, et `E` pour modifier le produit affiché.
2. **Testez un code-barres EAN-13 et un DataMatrix GS1** :
   - Scannez une boîte standard (EAN-13) puis une boîte portant un code 2D (GS1 DataMatrix avec lot et date d'expiration).
   - Vous pouvez également ouvrir **Simuler un Scan** dans la barre supérieure pour vérifier les alertes sonores (**Bips Sonores (Web Audio)**) et visuelles (**EXPIRÉ — NE PAS DÉLIVRER**).
3. **Si les chiffres s'affichent sous forme `&é"'(-è_çà`** :
   - Un scanner configuré en clavier US sur un Windows français (AZERTY) envoie des symboles au lieu des chiffres.
   - Allez dans **Paramètres → Paramètres Matériel & Comptoir** et activez **Correction AZERTY → QWERTY**.
   - Si des scans rapides sont coupés, ajustez légèrement le **Délai Max Entre Touches Scanner HID** (par défaut `60 ms`).
4. **Panier & Ajout automatique** :
   - L'interrupteur **Ajouter auto au panier** est propre à chaque PC : laissez-le activé au comptoir d'encaissement, ou désactivez-le sur un poste dédié à la vérification rapide des prix.
   - Si un lot scanné est expiré (ou si tous les lots en stock sont expirés), l'ajout au panier est bloqué avec une alerte rouge et sonore.

---

## 4. Import Fournisseur (Excel / CSV), Profils & Résumé du Jour

### Importer un catalogue ou un bon de livraison
1. Déverrouillez le PIN propriétaire, puis ouvrez **Import Fournisseur**.
2. Glissez-déposez votre fichier **Excel (`.xlsx`, `.xls`)** ou **CSV/TSV** (ou cliquez sur la zone pour le sélectionner). Si le classeur contient plusieurs onglets, choisissez la feuille souhaitée.
3. Associez les colonnes dans **Correspondance des Colonnes** :
   - **Requis** : Code / GTIN, Nom du produit, Prix fournisseur.
   - **Optionnel** : Prix d'Achat, DCI / Molécule Active, Marque / Forme, Tags, Lot, Expiration, Stock.
   - *Astuce* : les codes-barres numériques Excel (`6.13E+12`) sont automatiquement lus comme chiffres bruts pour ne pas être tronqués.
4. **Enregistrer un profil fournisseur** : saisissez le nom du grossiste (ex. *Grossiste Alpha*) et cliquez sur **Sauvegarder Profil** pour réutiliser la même correspondance lors des prochains arrivages. Un profil sélectionné peut être supprimé avec l'icône corbeille.
5. Vérifiez le **Résumé Avant Import** (nouveaux produits, prix fournisseurs mis à jour, prix personnalisés préservés, lignes ignorées) :
   - Par défaut, **vos prix personnalisés, tags et notes ne sont jamais écrasés**.
   - Cochez **Mettre à jour les noms existants** seulement si vous souhaitez renommer vos fiches.
   - Cochez **Ajouter les quantités importées aux produits et lots existants (mode réapprovisionnement)** uniquement lors d'une réception de marchandise (cette case se décoche automatiquement après l'import pour éviter un double ajout accidentel).
6. Cliquez sur **Lancer l'Import**.

### Suivi quotidien & rapports
- **Résumé du Jour** (sur l'écran **Comptoir Scan**) : affiche en direct la **Recette**, le nombre de **Ventes** et d'**Unités** vendues pour la journée locale ; cliquez sur **Détails** pour consulter l'historique détaillé (reçu, rendu).
- **Rapports & Stats** (protégé par PIN propriétaire) : consultation sur **3, 6 ou 12 mois** (total ventes, total achats, solde net, détail par produit, export CSV compatible Excel) et outil **Archiver & Compacter** pour garder la base rapide sur le long terme (les opérations de plus de 13 mois sont archivées en totaux mensuels après sauvegarde de sécurité).

---

## 5. Sauvegardes Automatiques & Restauration

### Sauvegardes quotidiennes
- Une sauvegarde SQLite complète et cohérente est créée **automatiquement chaque jour** au démarrage (et vérifiée toutes les heures) dans :
  **`Documents\PharmaScan_Backups`**
- Les **30 dernières sauvegardes** sont conservées automatiquement.
- Une sauvegarde de sécurité supplémentaire est aussi déclenchée avant chaque opération sensible (*Restauration SQLite*, *Restauration JSON*, *Réinitialiser Démo*, *Tout Effacer*, *Archiver & Compacter*).

### Bonne pratique : copie hebdomadaire sur clé USB
1. Ouvrez **Paramètres → Sauvegarde & Portabilité** et cliquez sur **Ouvrir Dossier** (PIN requis).
2. Une fois par semaine, copiez les fichiers `.db` récents de `Documents\PharmaScan_Backups` sur une **clé USB dédiée** (conservée hors de l'officine si possible) ou un disque externe.
3. Pour une archive complémentaire lisible ou un export tableur, utilisez **Exporter Sauvegarde JSON** et **Exporter Inventaire CSV**.

### Restaurer une sauvegarde
1. Dans **Paramètres → Sauvegarde & Portabilité**, cliquez sur **Restaurer Backup** (PIN requis).
2. Confirmez, puis sélectionnez le fichier `.db` souhaité dans `Documents\PharmaScan_Backups` (ou depuis votre clé USB).
3. Une sauvegarde de sécurité de l'état actuel est automatiquement créée avant le remplacement de la base.

> *En mode 2 PC, les sauvegardes, restaurations, réinitialisations et archivages sont réservés exclusivement au **PC Principal (Serveur)**.*

---

## 6. Configuration Réseau 2 PC (LAN)

PharmaScan POS permet de relier un **PC Principal (PC 1)** et un **PC Comptoir (PC 2)** sur le même réseau local (câble Ethernet recommandé, ou Wi-Fi privé).

### Étape A — Configurer le PC 1 en « PC Principal (Serveur) »
1. Ouvrez **Paramètres → Réseau Multi-PC (LAN)** (déverrouillez le PIN si nécessaire).
2. Sélectionnez **PC Principal (Serveur)**.
3. Laissez le **Port réseau (LAN)** par défaut (**`3847`**), sauf si un autre logiciel l'utilise déjà (dans ce cas, choisissez un autre port entre `1024` et `65535`).
4. Cliquez sur **Enregistrer et appliquer** :
   - Le voyant en bas de la barre latérale passe à **PC Principal · Actif** (vert) avec le compteur de PC connectés.
5. Notez :
   - Une **adresse IP locale** affichée dans **Adresses IP locales de ce PC** (ex. `192.168.1.50`), ou le **Nom du PC**.
   - La **Clé d'appairage** (utilisez le bouton **Copier** ; cette clé est masquée tant que le PIN propriétaire est verrouillé).
6. **Pare-feu Windows (réseau privé uniquement)** :
   - Vérifiez que le réseau de la pharmacie est défini en profil **Privé** (et non *Public*) dans Windows → *Paramètres → Réseau et Internet*.
   - Lorsque le pare-feu Windows demande l'autorisation pour **PharmaScan POS**, autorisez **Réseaux privés** uniquement (décochez *Réseaux publics*).
7. **Réservation DHCP sur le routeur Wi-Fi (fortement recommandé)** :
   - Dans l'interface de votre routeur/box, fixez l'adresse IP locale du PC 1 (réservation DHCP) afin qu'elle ne change jamais après une coupure de courant ou un redémarrage du routeur.

### Étape B — Configurer le PC 2 en « PC Comptoir (Client) »
1. Installez **PharmaScan POS Setup 1.0.0.exe** sur le PC 2 et lancez l'application.
2. Ouvrez **Paramètres → Réseau Multi-PC (LAN)**.
3. Sélectionnez **PC Comptoir (Client)**.
4. Renseignez :
   - **Adresse IP ou nom du PC Principal** : ex. `192.168.1.50` (ou le nom exact affiché sur le PC 1).
   - **Port réseau (LAN)** : identique au PC 1 (`3847` par défaut).
   - **Clé d'appairage** : saisissez ou collez la clé exacte affichée sur le PC 1.
5. Cliquez sur **Tester la connexion** :
   - Un badge vert **Connexion réussie — NOM-DU-PC (X ms)** confirme que les deux PC communiquent correctement.
6. Cliquez sur **Enregistrer et appliquer** :
   - Les ventes, stocks, lots, prix et alertes se synchronisent désormais en **temps réel** entre les deux comptoirs.
   - Chaque PC conserve indépendamment son propre délai scanner, son réglage **Correction AZERTY → QWERTY**, ses bips sonores et son option **Ajouter auto au panier**.
   - Chaque PC possède sa propre session de déverrouillage PIN propriétaire.

### Dépannage réseau rapide
- **Ordre d'allumage** : allumez **toujours le PC 1 (PC Principal) en premier** et attendez l'ouverture de PharmaScan POS avant d'encaisser sur le PC 2.
- **Bandeau rouge « Connexion au PC Principal interrompue »** :
  - Vérifiez que le PC 1 est allumé, que PharmaScan POS y est ouvert et que les deux PC sont sur le même réseau Wi-Fi/câble.
  - La validation des ventes est temporairement suspendue sur le PC 2 pour éviter toute vente en double sur la dernière boîte en stock.
  - Cliquez sur **Reconnecter** dans le bandeau rouge (ou ouvrez **Paramètres Réseau** si l'adresse IP du PC 1 a changé).
- **Erreur « Clé d'appairage refusée »** : si la clé a été régénérée sur le PC 1 (**Régénérer la clé**), saisissez la nouvelle clé sur le PC 2 dans **Paramètres Réseau**, testez, puis enregistrez.
- **Erreur « Le port 3847 est déjà utilisé »** : changez le port sur le PC 1 (ex. `3848`), enregistrez, puis mettez le même port sur le PC 2.
- **Démarrage hors ligne sur le PC 2** : si le PC 1 est éteint au lancement du PC 2, cliquez sur **Paramètres Réseau** sur l'écran d'erreur pour modifier l'IP, la clé ou repasser temporairement en **PC Unique (Autonome)**.

---

## 7. Checklist de Mise en Service (Avant Utilisation Quotidienne)

- [ ] **PharmaScan POS Setup 1.0.0.exe** installé et raccourci présent sur le Bureau (PC 1 et PC 2 si réseau).
- [ ] **Code PIN propriétaire** (4–6 chiffres) défini et durée de verrouillage automatique réglée.
- [ ] **Scanner USB 2D testé** avec un EAN-13 et un GS1 DataMatrix (lot + date d'expiration bien détectés).
- [ ] Option **Correction AZERTY → QWERTY** vérifiée (aucun caractère `&é"'(-è_çà` à la place des chiffres).
- [ ] **Bips sonores** audibles au comptoir (OK, avertissement péremption proche, alarme expiré).
- [ ] **Test de vente & calcul de monnaie** validé puis vérifié dans le **Résumé du Jour**.
- [ ] **Import fournisseur Excel/CSV** testé avec sauvegarde d'au moins un profil grossiste.
- [ ] **Sauvegarde manuelle** créée et vérifiée dans `Documents\PharmaScan_Backups` (+ emplacement clé USB prêt).
- [ ] *(Si 2 PC)* **PC 1** configuré en **PC Principal (Serveur)** avec profil réseau **Privé** dans Windows et **réservation DHCP** sur le routeur.
- [ ] *(Si 2 PC)* **PC 2** configuré en **PC Comptoir (Client)**, **Tester la connexion** vert, puis **Enregistrer et appliquer** effectué.
- [ ] *(Si 2 PC)* Synchronisation en temps réel vérifiée : une vente ou modification sur le PC 2 apparaît immédiatement sur le PC 1 (et inversement).
- [ ] Équipe informée : verrouiller le mode propriétaire en quittant le comptoir, allumer le PC 1 avant le PC 2, et ne jamais ignorer une bannière rouge **EXPIRÉ — NE PAS DÉLIVRER**.
