// --- Configuration et Initialisation ---
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const app = express();
const PORT = 3000;

// L'URI MongoDB par défaut.
const MONGODB_URI = "mongodb://localhost:27017";
const DB_NAME = "game_collection_db";
const COLLECTION_NAME = "games";

// Middleware pour analyser le JSON
app.use(express.json());

// Middleware CORS (nécessaire pour l'interface graphique)
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
});

let db;
let gamesCollection;

// Schéma minimal pour la validation côté serveur (titre, genre, plateforme sont requis)
const gameSchema = {
    titre: { type: 'string', required: true, minLength: 1 },
    genre: { type: 'array', required: true, minItems: 1 },
    plateforme: { type: 'array', required: true, minItems: 1 },
};

/**
 * Fonction de validation simplifiée.
 * Vérifie uniquement les champs requis.
 * @param {object} data - Les données du jeu à valider
 * @param {boolean} isNew - Vrai si c'est un nouvel ajout (vérifie les champs requis)
 * @returns {Array<string>} - Liste des erreurs de validation
 */
function validateGameData(data, isNew = false) {
    const errors = [];

    // Vérification des champs requis pour l'ajout
    if (isNew) {
        if (!data.titre || typeof data.titre !== 'string' || data.titre.trim().length === 0) {
            errors.push("Le champ 'titre' est requis et doit être une chaîne non vide.");
        }
        if (!Array.isArray(data.genre) || data.genre.length === 0) {
            errors.push("Le champ 'genre' est requis et doit contenir au moins un élément.");
        }
        if (!Array.isArray(data.plateforme) || data.plateforme.length === 0) {
            errors.push("Le champ 'plateforme' est requis et doit contenir au moins un élément.");
        }
    }
    // Simplification : les autres validations de type/contrainte sont ignorées pour la version "4h".

    return errors;
}

// --- Connexion à MongoDB ---
async function connectToMongo() {
    try {
        const client = new MongoClient(MONGODB_URI);
        await client.connect();
        db = client.db(DB_NAME);
        gamesCollection = db.collection(COLLECTION_NAME);
        console.log("Connecté à MongoDB avec succès.");
    } catch (error) {
        console.error("Échec de la connexion à MongoDB :", error);
        process.exit(1);
    }
}

// --- Endpoints CRUD de Base ---

// POST /api/games - Ajouter un nouveau jeu
app.post('/api/games', async (req, res) => {
    const newGame = req.body;
    const errors = validateGameData(newGame, true);

    if (errors.length > 0) {
        return res.status(400).json({ message: "Erreur de validation", errors });
    }

    try {
        const gameToInsert = {
            ...newGame,
            // Assurer que termine est un booléen
            termine: newGame.termine === true,
            date_ajout: new Date(),
            date_modification: new Date()
        };

        const result = await gamesCollection.insertOne(gameToInsert);
        // Répondre avec le document inséré
        res.status(201).json({ id: result.insertedId, ...gameToInsert });

    } catch (error) {
        console.error("Erreur lors de l'ajout du jeu:", error);
        res.status(500).json({ message: "Erreur serveur lors de l'ajout du jeu" });
    }
});

// GET /api/games - Lister tous les jeux
app.get('/api/games', async (req, res) => {
    try {
        // Récupération simple de tous les jeux, sans filtrage
        const games = await gamesCollection.find({}).toArray();

        // Mapper les documents pour inclure l'ID au format string
        const formattedGames = games.map(game => ({
            id: game._id.toString(),
            ...game
        }));

        res.json(formattedGames);
    } catch (error) {
        console.error("Erreur lors de la récupération des jeux:", error);
        res.status(500).json({ message: "Erreur serveur lors de la récupération des jeux" });
    }
});

// GET /api/games/:id - Obtenir un jeu spécifique
app.get('/api/games/:id', async (req, res) => {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "ID de jeu non valide" });
    }

    try {
        const game = await gamesCollection.findOne({ _id: new ObjectId(id) });

        if (!game) {
            return res.status(404).json({ message: "Jeu non trouvé" });
        }

        const formattedGame = { id: game._id.toString(), ...game };
        res.json(formattedGame);

    } catch (error) {
        console.error("Erreur lors de la récupération du jeu:", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// PUT /api/games/:id - Modifier un jeu
app.put('/api/games/:id', async (req, res) => {
    const id = req.params.id;
    const updatedData = req.body;

    if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "ID de jeu non valide" });
    }

    // Retirer les champs non modifiables
    delete updatedData.id;
    delete updatedData._id;
    delete updatedData.date_ajout;

    // Validation des données (simple)
    const errors = validateGameData(updatedData, false);
    if (errors.length > 0) {
        return res.status(400).json({ message: "Erreur de validation", errors });
    }

    try {
        const result = await gamesCollection.updateOne(
            { _id: new ObjectId(id) },
            {
                $set: {
                    ...updatedData,
                    date_modification: new Date() // Mettre à jour la date de modification
                }
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({ message: "Jeu non trouvé" });
        }

        // Récupérer le document mis à jour pour la réponse
        const updatedGame = await gamesCollection.findOne({ _id: new ObjectId(id) });
        res.json({ id: id, ...updatedGame });

    } catch (error) {
        console.error("Erreur lors de la modification du jeu:", error);
        res.status(500).json({ message: "Erreur serveur lors de la modification du jeu" });
    }
});

// DELETE /api/games/:id - Supprimer un jeu
app.delete('/api/games/:id', async (req, res) => {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "ID de jeu non valide" });
    }

    try {
        const result = await gamesCollection.deleteOne({ _id: new ObjectId(id) });

        if (result.deletedCount === 0) {
            return res.status(404).json({ message: "Jeu non trouvé" });
        }

        res.status(204).send(); // Suppression réussie

    } catch (error) {
        console.error("Erreur lors de la suppression du jeu:", error);
        res.status(500).json({ message: "Erreur serveur lors de la suppression du jeu" });
    }
});


// --- Lancement du Serveur ---

connectToMongo().then(() => {
    app.listen(PORT, () => {
        console.log(`Serveur API Collection de Jeux en cours d'exécution sur http://localhost:${PORT}`);
    });
});