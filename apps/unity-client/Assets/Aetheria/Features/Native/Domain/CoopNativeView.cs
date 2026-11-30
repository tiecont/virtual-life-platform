using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Xml.Linq;

namespace Aetheria.Networking
{
    // Strict, read-only validation of the canonical `arena8-coop.view.v1`
    // projection. Every participant, board tile, boss value and terminal phase
    // comes from the committed cooperative reducer; Unity renders this projection
    // and submits bounded intents, never damage, rewards or seat outcomes.
    public sealed class CoopNativeView
    {
        public const string Ruleset = "arena8-coop-pve";
        public const string FunctionalSoloRuleset = "arena8-functional-pve";
        public const int ElementalVersion = 1;
        public const int FunctionalVersion = 2;
        public const int TimedFunctionalVersion = 3;
        public const int SoloTimedFunctionalVersion = 2;
        public const int SharedJewelVersion = 5;
        public const int SoloSharedJewelVersion = 4;
        public const int AdvancedFunctionalVersion = 4;
        public const int SoloAdvancedFunctionalVersion = 3;
        public const int Seats = 4;
        public const int Side = 8;
        public const int Cells = Side * Side;
        public const int MaxTurn = 4096;
        public const int MaxRound = 1000;
        private const int TechnicalMaxCounter = ushort.MaxValue;
        private const int AdvancedMaxMultiplier = 8;
        private const int MaxChillReductionPm = 999;
        private const int MaxJewelFeedback = 64;
        public const uint MaxHealth = uint.MaxValue;
        public const int MaxMana = ushort.MaxValue;
        public const int MaxRage = ushort.MaxValue;
        public const int MaxCooldown = byte.MaxValue;
        public const string Guard = "guard";
        public const string Skill = "skill";
        public const string Signature = "signature";
        public const string Ultimate = "ultimate";
        public const string FireZone = "fire-zone";
        private static readonly string[] Elements = { "fire", "water", "electric", "ghost", "ground", "light" };
        private static readonly string[] TileKinds = { "sword", "mana", "rage", "heart", "shield", "special" };
        private static readonly string[] AdvancedTileKinds =
            TileKinds.Concat(new[] { "nature", "frost", "astral" }).ToArray();
        private static readonly string[] Statuses = { "attack-buff", "defense-buff", "vulnerability" };
        private static readonly string[] AbilityKinds = { Guard, Skill, Signature, Ultimate, FireZone };

        public sealed class Tile
        {
            public string Element { get; }
            public string Kind { get; }
            public string Identity => Kind ?? Element;
            public int Multiplier { get; }

            internal Tile(string identity, int multiplier, bool functional)
            {
                Element = functional ? null : identity;
                Kind = functional ? identity : null;
                Multiplier = multiplier;
            }
        }

        public sealed class BoardTransition
        {
            public int First { get; }
            public int Second { get; }
            public IReadOnlyList<CascadeStep> Steps { get; }

            internal BoardTransition(int first, int second, CascadeStep[] steps)
            {
                First = first;
                Second = second;
                Steps = Array.AsReadOnly(steps);
            }
        }

        public sealed class CascadeStep
        {
            public ulong Cleared { get; }
            public IReadOnlyList<Tile> Board { get; }

            internal CascadeStep(ulong cleared, Tile[] board)
            {
                Cleared = cleared;
                Board = board == null ? null : Array.AsReadOnly(board);
            }
        }

        public sealed class JewelEffect
        {
            public string Kind { get; }
            public int? Seat { get; }
            public long Value { get; }
            public int? Cell { get; }

            internal JewelEffect(string kind, int? seat, long value, int? cell)
            { Kind = kind; Seat = seat; Value = value; Cell = cell; }
        }

        public sealed class DuelHud
        {
            public readonly uint Health, Shield;
            public readonly int Mana, Rage;
            public readonly IReadOnlyList<Status> Statuses;
            public readonly DuelEffect Effects;

            internal DuelHud(XElement row, uint maxHealth)
            {
                ProjectionJson.ObjectFields(row, "hp", "mana", "rage", "shield", "statuses", "effects");
                Health = CombatValue(row.Element("hp"), 0);
                if (Health > maxHealth) throw new FormatException("Duel health exceeds maximum");
                Mana = Bounded(row.Element("mana"), 0, MaxMana);
                Rage = Bounded(row.Element("rage"), 0, MaxRage);
                Shield = CombatValue(row.Element("shield"), 0);
                Statuses = Array.AsReadOnly(ProjectionJson.Array(row.Element("statuses"), 4).Select(ReadStatus).ToArray());
                Effects = new DuelEffect(row.Element("effects"));
            }
        }

        public sealed class DuelAction
        {
            public int Seat { get; }
            public string Action { get; }
            public string SkillId { get; }
            public uint Damage { get; }
            public ulong ShieldDamage { get; }
            public bool NormalAttack { get; }
            public IReadOnlyList<DuelHud> HudAfter { get; }
            public BoardTransition BoardMotion { get; }
            public IReadOnlyList<Tile> BoardBefore { get; }
            public IReadOnlyList<Tile> BoardAfter { get; }
            public IReadOnlyList<JewelEffect> JewelFeedback { get; }

            internal DuelAction(int seat, string action, string skillId, uint damage, ulong shieldDamage,
                bool normalAttack, BoardTransition motion, Tile[] before, Tile[] after, JewelEffect[] jewels, DuelHud[] hud)
            {
                Seat = seat; Action = action; SkillId = skillId; Damage = damage; ShieldDamage = shieldDamage;
                HudAfter = hud == null ? null : Array.AsReadOnly(hud);
                NormalAttack = normalAttack; BoardMotion = motion;
                BoardBefore = before == null ? null : Array.AsReadOnly(before);
                BoardAfter = after == null ? null : Array.AsReadOnly(after);
                JewelFeedback = Array.AsReadOnly(jewels);
            }
        }

        public sealed class DuelEffect
        {
            public int ArmorBreakPm { get; }
            public int CurseBonusPm { get; }
            public int CurseTurns { get; }
            public uint DotDamage { get; }
            public int DotTurns { get; }
            public int ChillReductionPm { get; }

            internal DuelEffect(XElement effect)
            {
                ProjectionJson.ObjectFields(effect, "armorBreakPm", "curse", "dotDamage", "dotTurns", "chillReductionPm");
                ArmorBreakPm = Bounded(effect.Element("armorBreakPm"), 1000, 10_000);
                DotDamage = CombatValue(effect.Element("dotDamage"), 0);
                DotTurns = Bounded(effect.Element("dotTurns"), 0, 32);
                ChillReductionPm = Bounded(effect.Element("chillReductionPm"), 0, MaxChillReductionPm);
                var curse = effect.Element("curse") ?? throw new FormatException("Missing duel curse");
                if (ProjectionJson.Type(curse) != "null")
                {
                    ProjectionJson.ObjectFields(curse, "bonusPm", "turns");
                    CurseBonusPm = Bounded(curse.Element("bonusPm"), 1, 9000);
                    CurseTurns = Bounded(curse.Element("turns"), 1, 32);
                }
                if ((DotDamage == 0) != (DotTurns == 0)) throw new FormatException("Invalid duel damage-over-time status");
            }
        }

        public sealed class Status
        {
            public string Kind { get; }
            public int Value { get; }
            public int Turns { get; }
            internal Status(string kind, int value, int turns) { Kind = kind; Value = value; Turns = turns; }
        }

        public sealed class Contribution
        {
            public ulong Damage { get; }
            public ulong Healing { get; }
            public ulong Shielding { get; }
            internal Contribution(ulong damage, ulong healing, ulong shielding)
            { Damage = damage; Healing = healing; Shielding = shielding; }
        }

        public sealed class Participant
        {
            public int Seat { get; }
            public string PetId { get; }
            public int Level { get; }
            public uint Health { get; }
            public uint MaxHealth { get; }
            public uint Attack { get; }
            public uint Defense { get; }
            public int CritRateBp { get; }
            public int CritDamageBp { get; }
            public int Mana { get; }
            public int Rage { get; }
            public uint Shield { get; }
            public int ShieldTurns { get; }
            public IReadOnlyList<int> Cooldowns { get; }
            public IReadOnlyList<int> SkillLevels { get; }
            public IReadOnlyList<Status> Statuses { get; }
            public Contribution Contribution { get; }
            public bool Alive { get; }
            public bool HasUltimate { get; }
            public bool UltimateReady { get; }
            public IReadOnlyList<string> Passives { get; }
            public int FireZoneTurns { get; }
            /// Zero is the base roster entry; 1..3 is the committed Pet form.
            public int Form { get; }
            /// Published power class (S/A/B) used for card and profile identity.
            public string Rank { get; }
            /// Published catalog name for player-facing card identity.
            public string Name { get; }

            internal Participant(int seat, string petId, int level, uint health, uint maxHealth, uint attack, uint defense,
                int critRateBp, int critDamageBp, int mana, int rage, uint shield, int shieldTurns,
                int[] cooldowns, int[] skillLevels, Status[] statuses, Contribution contribution, bool alive,
                bool hasUltimate, bool ultimateReady, string[] passives, int fireZoneTurns, int form = 0,
                string rank = null, string name = null)
            {
                Seat = seat; PetId = petId; Level = level; Health = health; MaxHealth = maxHealth;
                Attack = attack; Defense = defense; CritRateBp = critRateBp; CritDamageBp = critDamageBp;
                Mana = mana; Rage = rage; Shield = shield; ShieldTurns = shieldTurns;
                Cooldowns = Array.AsReadOnly(cooldowns); SkillLevels = Array.AsReadOnly(skillLevels); Statuses = Array.AsReadOnly(statuses);
                Contribution = contribution; Alive = alive;
                HasUltimate = hasUltimate; UltimateReady = ultimateReady;
                Passives = Array.AsReadOnly(passives ?? Array.Empty<string>());
                FireZoneTurns = fireZoneTurns;
                Form = form;
                Rank = rank;
                Name = name;
            }
        }

        public sealed class Boss
        {
            public uint Health { get; }
            public uint MaxHealth { get; }
            public int Phase { get; }
            public uint Shield { get; }
            public int ArmorBreakPm { get; }
            public uint DotDamage { get; }
            public int DotTurns { get; }
            public bool Transformed { get; }
            public string SkillId { get; }
            internal Boss(uint health, uint maxHealth, int phase, uint shield, int armorBreakPm,
                uint dotDamage, int dotTurns, bool transformed, string skillId)
            {
                Health = health; MaxHealth = maxHealth; Phase = phase; Shield = shield;
                ArmorBreakPm = armorBreakPm; DotDamage = dotDamage; DotTurns = dotTurns; Transformed = transformed;
                SkillId = skillId;
            }
        }

        public sealed class Pending
        {
            public int Targets { get; }
            public int Remaining { get; }
            public uint Damage { get; }
            internal Pending(int targets, int remaining, uint damage)
            { Targets = targets; Remaining = remaining; Damage = damage; }
        }

        public sealed class Ability
        {
            public string Kind { get; }
            public string Id { get; }
            public int Mana { get; }
            public int Rage { get; }
            public int Cooldown { get; }
            public bool Ready { get; }
            public int MaxCooldown { get; }
            public string EffectKind { get; }
            public string Target { get; }
            public uint PowerPm { get; }

            internal Ability(XElement value, string expectedKind, bool allowV3Fields)
            {
                if (allowV3Fields)
                    ProjectionJson.ObjectFields(value, "kind", "id", "mana", "rage", "cooldown", "ready",
                        "maxCooldown", "effectKind", "target", "powerPm");
                else
                    ProjectionJson.ObjectFields(value, "kind", "id", "mana", "rage", "cooldown", "ready");

                Kind = expectedKind != null ? Token(value.Element("kind"), expectedKind) : Token(value.Element("kind"), AbilityKinds);
                Id = allowV3Fields ? Text(value.Element("id"), 1, 64) : Text(value.Element("id"), 3, 128);
                Mana = Bounded(value.Element("mana"), 0, ushort.MaxValue);
                Rage = Bounded(value.Element("rage"), 0, ushort.MaxValue);
                Cooldown = Bounded(value.Element("cooldown"), 0, byte.MaxValue);
                Ready = ProjectionJson.Boolean(value.Element("ready"));

                if (!allowV3Fields) return;
                MaxCooldown = Bounded(value.Element("maxCooldown"), 0, byte.MaxValue);
                EffectKind = Text(value.Element("effectKind"), 1, 64);
                Target = Text(value.Element("target"), 1, 64);
                PowerPm = CombatValue(value.Element("powerPm"), 1);
            }
        }

        public IReadOnlyList<Ability> Abilities { get; }
        public string BossId { get; }
        public ulong Version { get; }
        public long Epoch { get; }
        public string Reward { get; }
        public string RulesetId { get; }
        public int RulesetVersion { get; }
        public string ContentHash { get; }
        public bool IsFunctionalBoard => RulesetVersion >= FunctionalVersion || RulesetId == FunctionalSoloRuleset;
        public bool IsTimed => RulesetVersion >= (RulesetId == FunctionalSoloRuleset
            ? SoloTimedFunctionalVersion : TimedFunctionalVersion);
        public bool HasAdvancedJewels => RulesetVersion >= (RulesetId == FunctionalSoloRuleset
            ? SoloAdvancedFunctionalVersion : AdvancedFunctionalVersion);
        public string ConfigDigest { get; }
        public int You { get; }
        public string Phase { get; }
        public int ActiveSeat { get; }
        public int Turn { get; }
        public int Round { get; }
        public Boss BossState { get; }
        public IReadOnlyList<Tile> Board { get; }
        public IReadOnlyList<Participant> Participants { get; }
        public Pending PendingAttack { get; }
        public int? TurnTimeoutMs { get; }
        public ulong? TurnDeadlineUnixMs { get; }
        public ulong? TurnRemainingMs { get; }
        public ulong? ServerUnixMs { get; }
        public int? MaxRounds { get; }
        public bool CanEndTurn { get; }
        public int FireZoneActiveTurns { get; }
        public int ChillReductionPm { get; }
        public IReadOnlyList<int> FireZoneCells { get; }
        public IReadOnlyList<JewelEffect> JewelFeedback { get; }
        public BoardTransition BoardMotion { get; }
        public bool IsPrivateDuel { get; }
        public IReadOnlyList<DuelAction> DuelActions { get; }
        public IReadOnlyList<DuelEffect> DuelEffects { get; }
        public bool HasSharedJewelBoard => RulesetVersion >= (RulesetId == FunctionalSoloRuleset
            ? SoloSharedJewelVersion : SharedJewelVersion);
        public bool Terminal => Phase == "won" || Phase == "lost";
        public Participant Own => Participants[You];

        private CoopNativeView(ulong version, long epoch, string reward, Fields fields)
        {
            Version = version; Epoch = epoch; Reward = reward;
            Abilities = Array.AsReadOnly(fields.Abilities); BossId = fields.BossId;
            RulesetId = fields.RulesetId; RulesetVersion = fields.RulesetVersion;
            ContentHash = fields.ContentHash; ConfigDigest = fields.ConfigDigest;
            You = fields.You; Phase = fields.Phase; ActiveSeat = fields.ActiveSeat; Turn = fields.Turn; Round = fields.Round;
            BossState = fields.Boss; Board = Array.AsReadOnly(fields.Board);
            Participants = Array.AsReadOnly(fields.Participants); PendingAttack = fields.Pending;
            TurnTimeoutMs = fields.TurnTimeoutMs;
            TurnDeadlineUnixMs = fields.TurnDeadlineUnixMs;
            TurnRemainingMs = fields.TurnRemainingMs;
            ServerUnixMs = fields.ServerUnixMs;
            MaxRounds = fields.MaxRounds;
            CanEndTurn = fields.CanEndTurn;
            FireZoneActiveTurns = fields.FireZoneActiveTurns;
            ChillReductionPm = fields.ChillReductionPm;
            FireZoneCells = Array.AsReadOnly(fields.FireZoneCells ?? Array.Empty<int>());
            JewelFeedback = Array.AsReadOnly(fields.JewelFeedback);
            BoardMotion = fields.BoardMotion;
            IsPrivateDuel = fields.IsPrivateDuel;
            DuelActions = Array.AsReadOnly(fields.DuelActions);
            DuelEffects = Array.AsReadOnly(fields.DuelEffects);
        }

#if UNITY_EDITOR || DEVELOPMENT_BUILD
        public static (IReadOnlyList<Tile> Before, IReadOnlyList<Tile> After, BoardTransition Motion)
            DecodeBoardReplay(byte[] bytes)
        {
            var root = ProjectionJson.Parse(bytes, 8);
            ProjectionJson.ObjectFields(root, "boardBefore", "boardAfter", "boardMotion");
            var before = ReadPackedBoard(Text(root.Element("boardBefore"), Cells * 2, Cells * 2));
            var after = ReadPackedBoard(Text(root.Element("boardAfter"), Cells * 2, Cells * 2));
            var motion = ReadBoardMotion(root.Element("boardMotion"));
            if (motion.Steps.Any(step => step.Board == null))
                throw new FormatException("A private board replay requires a fully refilled board.");
            return (Array.AsReadOnly(before), Array.AsReadOnly(after), motion);
        }
#endif

        public static CoopNativeView Decode(ulong version, byte[] bytes)
        {
            var root = ProjectionJson.Parse(bytes, 20);
            ProjectionJson.ObjectFields(root, "state", "epoch", "reward");
            var epoch = ProjectionJson.Integer(root.Element("epoch"));
            if (root.Element("reward") == null) throw new FormatException("Missing coop reward");
            var reward = ProjectionJson.OptionalString(root.Element("reward"));
            if (epoch < 1 || epoch > 1_000_000_000) throw new FormatException("Invalid coop epoch");
            if (reward != null && reward != "REWARD_PENDING" && reward != "GRANTED" && reward != "DECLINED")
                throw new FormatException("Invalid coop reward");
            var play = root.Element("state");
            if (play == null || ProjectionJson.Type(play) != "object")
                throw new FormatException("Missing coop play state");

            var ruleset = play.Element("ruleset");
            ProjectionJson.ObjectFields(ruleset, "id", "version", "contentHash", "configDigest");
            var fields = new Fields { Epoch = epoch, Reward = reward };
            fields.RulesetId = Token(ruleset.Element("id"), Ruleset, FunctionalSoloRuleset);
            var solo = fields.RulesetId == FunctionalSoloRuleset;
            fields.IsPrivateDuel = play.Element("duel") is XElement duel && ProjectionJson.Boolean(duel);
            var seatCount = fields.IsPrivateDuel ? 2 : solo ? 1 : Seats;
            var advancedVersion = solo ? SoloAdvancedFunctionalVersion : AdvancedFunctionalVersion;
            fields.RulesetVersion = Bounded(ruleset.Element("version"), ElementalVersion, solo ? SoloSharedJewelVersion : SharedJewelVersion);
            var advanced = fields.RulesetVersion >= advancedVersion;
            var shared = fields.RulesetVersion >= (solo ? SoloSharedJewelVersion : SharedJewelVersion);
            var timed = fields.RulesetVersion >= (solo ? SoloTimedFunctionalVersion : TimedFunctionalVersion);
            var allowedFields = new[]
            {
                "schemaVersion", "ruleset", "you", "phase", "activeSeat", "turn", "round",
                "boss", "board", "participants", "pending", "abilities", "bossId"
            };
            if (timed)
                allowedFields = allowedFields.Concat(new[]
                {
                    "turnTimeoutMs", "turnDeadlineUnixMs", "turnRemainingMs", "serverUnixMs",
                    "maxRounds", "canEndTurn", "fireZoneActiveTurns", "fireZoneCells"
                }).ToArray();
            if (advanced)
                allowedFields = allowedFields.Concat(new[] { "chillReductionPm", "jewelFeedback" }).ToArray();
            if (shared) allowedFields = allowedFields.Append("boardMotion").ToArray();
            if (fields.IsPrivateDuel && solo && shared)
                allowedFields = allowedFields.Concat(new[] { "duel", "duelEffects", "duelActions" }).ToArray();
            ProjectionJson.ObjectFields(play, allowedFields);

            if (ProjectionJson.Integer(play.Element("schemaVersion")) != 1) throw new FormatException("Invalid coop schema");

            fields.ContentHash = Hex(ruleset.Element("contentHash"));
            fields.ConfigDigest = Hex(ruleset.Element("configDigest"));
            fields.You = Bounded(play.Element("you"), 0, seatCount - 1);
            fields.Phase = Token(play.Element("phase"), "ready", "playing", "won", "lost");
            fields.ActiveSeat = Bounded(play.Element("activeSeat"), 0, seatCount - 1);
            var maxTurn = timed ? TechnicalMaxCounter : (fields.Phase == "lost" ? MaxTurn + 1 : MaxTurn);
            var maxRound = timed ? TechnicalMaxCounter : (fields.Phase == "lost" ? MaxRound + 1 : MaxRound);
            fields.Turn = Bounded(play.Element("turn"), 0, maxTurn);
            fields.Round = Bounded(play.Element("round"), 1, maxRound);

            if (timed)
            {
                fields.TurnTimeoutMs = Bounded(play.Element("turnTimeoutMs"), 1000, 300_000);
                fields.TurnDeadlineUnixMs = NullableUnsigned(play.Element("turnDeadlineUnixMs"));
                fields.TurnRemainingMs = NullableUnsigned(play.Element("turnRemainingMs"));
                fields.ServerUnixMs = Unsigned(play.Element("serverUnixMs"));
                var maxRounds = NullableUnsigned(play.Element("maxRounds"));
                if (maxRounds.HasValue && (maxRounds.Value == 0 || maxRounds.Value > TechnicalMaxCounter))
                    throw new FormatException("Coop maxRounds out of range");
                fields.MaxRounds = (int?)maxRounds;
                fields.CanEndTurn = ProjectionJson.Boolean(play.Element("canEndTurn"));
                fields.FireZoneActiveTurns = Bounded(play.Element("fireZoneActiveTurns"), 0, byte.MaxValue);
                fields.FireZoneCells = ProjectionJson.Array(play.Element("fireZoneCells"), Cells)
                    .Select(item => Bounded(item, 0, Cells - 1)).ToArray();
            }

            if (play.Element("abilities") != null)
            {
                var entries = ProjectionJson.Array(play.Element("abilities"), AbilityKinds.Length);
                if (!timed)
                {
                    if (entries.Length < 4) throw new FormatException("Incomplete ability projection");
                    fields.Abilities = entries.Select((value, slot) => new Ability(value, AbilityKinds[slot], false)).ToArray();
                }
                else
                {
                    if (entries.Length < 1) throw new FormatException("Incomplete ability projection");
                    var list = new Ability[entries.Length];
                    var lastOrder = -1;
                    for (var i = 0; i < entries.Length; i++)
                    {
                        var ability = new Ability(entries[i], null, true);
                        var order = Array.IndexOf(AbilityKinds, ability.Kind);
                        if (order <= lastOrder)
                            throw new FormatException("Duplicate or unordered ability kind");
                        lastOrder = order;
                        list[i] = ability;
                    }
                    fields.Abilities = list;
                }
                fields.BossId = Text(play.Element("bossId"), 3, 64);
            }
            if (advanced)
                fields.ChillReductionPm = Bounded(play.Element("chillReductionPm"), 0, MaxChillReductionPm);
            fields.Boss = ReadBoss(play.Element("boss"));
            fields.Board = ReadBoard(play.Element("board"), solo || fields.RulesetVersion >= FunctionalVersion, advanced);
            if (advanced && play.Element("jewelFeedback") is XElement jewelFeedback)
                fields.JewelFeedback = ReadJewelFeedback(jewelFeedback, fields.Board, seatCount, fields.You);
            if (shared && play.Element("boardMotion") is XElement boardMotion)
            {
                fields.BoardMotion = ReadBoardMotion(boardMotion);
                if (fields.BoardMotion.Steps.Last().Board == null && fields.Phase != "won" && fields.Phase != "lost")
                    throw new FormatException("A live cascade requires a refill board");
            }
            fields.Participants = ReadParticipants(play.Element("participants"), seatCount, timed);
            fields.Pending = ReadPending(play.Element("pending"), seatCount);
            if (fields.IsPrivateDuel) ReadPrivateDuel(play, fields);
            if (timed) ValidateTimedFields(fields);
            return new CoopNativeView(version, epoch, reward, fields);
        }

        private static void ReadPrivateDuel(XElement play, Fields fields)
        {
            if (fields.You != 0 || fields.BossId != "private-pet-duel" || fields.Pending != null ||
                fields.BoardMotion != null || fields.JewelFeedback.Length != 0 ||
                (fields.Phase is "ready" or "playing") && fields.ActiveSeat != 0)
                throw new FormatException("Invalid private Pet duel");
            var effects = ProjectionJson.Array(play.Element("duelEffects"), 2);
            if (effects.Length != 2) throw new FormatException("Missing duel statuses");
            fields.DuelEffects = effects.Select(item => new DuelEffect(item)).ToArray();
            if (play.Element("duelActions") is not XElement actions) return;
            var items = ProjectionJson.Array(actions, 2);
            if (items.Length == 0 || fields.Phase == "ready" || fields.Phase == "playing" && items.Length != 2)
                throw new FormatException("Invalid ordered duel actions");
            fields.DuelActions = new DuelAction[items.Length];
            for (int seat = 0; seat < items.Length; seat++)
            {
                var row = items[seat];
                ProjectionJson.ObjectFields(row, "seat", "action", "skillId", "damage", "shieldDamage", "normalAttack",
                    "boardMotion", "boardBefore", "boardAfter", "jewelFeedback", "hudAfter");
                var action = Token(row.Element("action"), "swap", Guard, Skill, Signature, Ultimate, "end-turn", "expire-turn");
                var skillId = row.Element("skillId") is XElement id ? Text(id, 3, 64) : null;
                var isSkill = action is Guard or Skill or Signature or Ultimate;
                var normalAttack = ProjectionJson.Boolean(row.Element("normalAttack"));
                var motion = row.Element("boardMotion") is XElement transition ? ReadBoardMotion(transition) : null;
                var before = row.Element("boardBefore") is XElement pre ? ReadPackedBoard(Text(pre, Cells * 2, Cells * 2)) : null;
                var terminal = fields.Phase is "won" or "lost";
                var after = row.Element("boardAfter") is XElement post ? ReadPackedBoard(Text(post, Cells * 2, Cells * 2),
                    allowEmpty: terminal && seat == items.Length - 1) : null;
                if (Bounded(row.Element("seat"), 0, 1) != seat || (skillId != null) != isSkill ||
                    (before == null) != (after == null) || (motion != null && before == null) ||
                    (action != "swap" && (motion != null || before != null || normalAttack)))
                    throw new FormatException("Invalid private Pet duel action");
                var jewels = row.Element("jewelFeedback") is XElement feedback
                    ? ReadJewelFeedback(feedback, after ?? fields.Board, 2, seat) : Array.Empty<JewelEffect>();
                DuelHud[] hud = null;
                if (row.Element("hudAfter") is XElement snapshot)
                {
                    var seats = ProjectionJson.Array(snapshot, 2);
                    if (seats.Length != 2) throw new FormatException("Incomplete duel HUD");
                    hud = seats.Select((item, i) => new DuelHud(item, fields.Participants[i].MaxHealth)).ToArray();
                }
                fields.DuelActions[seat] = new DuelAction(seat, action, skillId,
                    CombatValue(row.Element("damage"), 0), Unsigned(row.Element("shieldDamage")),
                    normalAttack, motion, before, after, jewels, hud);
            }
        }

        private static void ValidateTimedFields(Fields fields)
        {
            var deadline = fields.TurnDeadlineUnixMs;
            var serverTime = fields.ServerUnixMs.Value;
            ulong? remaining = deadline.HasValue ? (deadline.Value > serverTime ? deadline.Value - serverTime : 0) : null;
            var playing = fields.Phase == "playing";
            if (fields.TurnRemainingMs != remaining || (!playing && deadline.HasValue) ||
                (fields.CanEndTurn && (!playing || fields.You != fields.ActiveSeat ||
                    !fields.Participants[fields.You].Alive || remaining == 0)))
                throw new FormatException("Inconsistent coop turn projection");
            if (fields.FireZoneCells.Distinct().Count() != fields.FireZoneCells.Length ||
                (fields.FireZoneActiveTurns > 0) != (fields.FireZoneCells.Length > 0))
                throw new FormatException("Inconsistent coop Fire Zone projection");
        }

        private static Boss ReadBoss(XElement boss)
        {
            ProjectionJson.ObjectFields(boss, "hp", "maxHp", "phase", "shield", "armorBreakPm",
                "dotDamage", "dotTurns", "transformed", "skillId");
            var maxHealth = CombatValue(boss.Element("maxHp"), 1);
            var health = CombatValue(boss.Element("hp"), 0);
            if (health > maxHealth) throw new FormatException("Boss health exceeds its maximum");
            return new Boss(health, maxHealth, Bounded(boss.Element("phase"), 1, 2),
                CombatValue(boss.Element("shield"), 0), Bounded(boss.Element("armorBreakPm"), 0, 10_000),
                CombatValue(boss.Element("dotDamage"), 0), Bounded(boss.Element("dotTurns"), 0, 100),
                ProjectionJson.Boolean(boss.Element("transformed")),
                boss.Element("skillId") is { } skill ? Text(skill, 3, 64) : null);
        }

        private static Tile[] ReadBoard(XElement board, bool functional, bool advanced)
        {
            var items = ProjectionJson.Array(board, Cells);
            if (items.Length != Cells) throw new FormatException("Invalid coop board size");
            var tiles = new Tile[Cells];
            var field = functional ? "kind" : "element";
            var identities = advanced ? AdvancedTileKinds : functional ? TileKinds : Elements;
            for (var index = 0; index < items.Length; index += 1)
            {
                var item = items[index];
                if (ProjectionJson.Type(item) == "null")
                {
                    if (ProjectionJson.Scalar(item, "null").Length != 0) throw new FormatException("Invalid coop tile");
                    continue;
                }
                ProjectionJson.ObjectFields(item, field, "multiplier");
                tiles[index] = new Tile(Token(item.Element(field), identities),
                    Bounded(item.Element("multiplier"), 1, advanced ? AdvancedMaxMultiplier : Cells), functional);
            }
            return tiles;
        }

        private static BoardTransition ReadBoardMotion(XElement field)
        {
            const int maxSteps = 32;
            const int side = 8;
            ProjectionJson.ObjectFields(field, "first", "second", "steps");
            var first = Bounded(field.Element("first"), 0, Cells - 1);
            var second = Bounded(field.Element("second"), 0, Cells - 1);
            if (Math.Abs(first / side - second / side) + Math.Abs(first % side - second % side) != 1)
                throw new FormatException("Invalid animated swap cells");
            var steps = ProjectionJson.Array(field.Element("steps"), maxSteps);
            if (steps.Length == 0) throw new FormatException("Empty board transition");
            var result = new CascadeStep[steps.Length];
            for (var i = 0; i < steps.Length; i++)
            {
                var step = steps[i];
                ProjectionJson.ObjectFields(step, "clear", "board");
                var mask = ProjectionJson.Scalar(step.Element("clear"), "string");
                if (mask.Length != 16 || !ulong.TryParse(mask, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var cleared))
                    throw new FormatException("Invalid cascade clear mask");
                var boardField = step.Element("board") ?? throw new FormatException("Missing cascade board");
                var packed = ProjectionJson.OptionalString(boardField);
                if (packed == null && (cleared == 0 || i != steps.Length - 1))
                    throw new FormatException("Invalid terminal cascade");
                var board = packed == null ? null : ReadPackedBoard(packed);
                result[i] = new CascadeStep(cleared, board);
            }
            if (result[0].Cleared == 0) throw new FormatException("Missing first match");
            return new BoardTransition(first, second, result);
        }

        private static Tile[] ReadPackedBoard(string packed, bool allowEmpty = false)
        {
            if (packed.Length != Cells * 2) throw new FormatException("Invalid packed board size");
            var board = new Tile[Cells];
            for (var cell = 0; cell < Cells; cell++)
            {
                var kind = packed[cell * 2] - '0';
                var multiplier = packed[cell * 2 + 1] - '0';
                if (allowEmpty && packed[cell * 2] == 'x' && packed[cell * 2 + 1] == 'x') continue;
                if (kind < 0 || kind >= AdvancedTileKinds.Length || multiplier < 1 || multiplier > AdvancedMaxMultiplier)
                    throw new FormatException("Invalid packed board tile");
                board[cell] = new Tile(AdvancedTileKinds[kind], multiplier, true);
            }
            return board;
        }

        private static JewelEffect[] ReadJewelFeedback(XElement field, Tile[] board, int seats, int you)
        {
            var upgraded = new HashSet<int>();
            var basic = new HashSet<(string, int)>();
            return ProjectionJson.Array(field, MaxJewelFeedback).Select(row =>
            {
                var kind = Token(row.Element("kind"), "nature-cleanse", "chill-armed", "chill-consumed", "astral-upgrade",
                    "sword-damage", "mana-gain", "rage-gain", "special-mana", "special-rage", "heart-heal", "shield-grant");
                var astral = kind == "astral-upgrade";
                var consumed = kind == "chill-consumed";
                if (astral) ProjectionJson.ObjectFields(row, "kind", "seat", "value", "cell");
                else ProjectionJson.ObjectFields(row, "kind", "seat", "value");

                int? seat = consumed ? null : Bounded(row.Element("seat"), 0, seats - 1);
                if (consumed && NullableUnsigned(row.Element("seat")).HasValue)
                    throw new FormatException("Unexpected Chill feedback seat");
                int? cell = astral ? Bounded(row.Element("cell"), 0, Cells - 1) : null;
                var actorYield = kind is "sword-damage" or "mana-gain" or "rage-gain" or "special-mana" or "special-rage";
                if ((actorYield && seat != you) ||
                    ((actorYield || kind is "heart-heal" or "shield-grant") && !basic.Add((kind, seat.Value))))
                    throw new FormatException("Invalid basic jewel feedback seat");
                var maximum = kind switch
                {
                    "sword-damage" => 2L * uint.MaxValue, // both Boss phases can be hit by this swap
                    "heart-heal" or "shield-grant" => (long)uint.MaxValue,
                    "mana-gain" or "rage-gain" or "special-mana" or "special-rage" => ushort.MaxValue,
                    "nature-cleanse" => MaxJewelFeedback,
                    "astral-upgrade" => AdvancedMaxMultiplier,
                    _ => MaxChillReductionPm
                };
                var amount = ProjectionJson.Integer(row.Element("value"));
                if (amount < (astral ? 2 : 1) || amount > maximum) throw new FormatException("Invalid jewel effect value");
                if (cell.HasValue && (!upgraded.Add(cell.Value) ||
                    board[cell.Value]?.Multiplier != amount || !TileKinds.Contains(board[cell.Value].Kind)))
                    throw new FormatException("Invalid Astral feedback cell");
                return new JewelEffect(kind, seat, amount, cell);
            }).ToArray();
        }

        private static Participant[] ReadParticipants(XElement participants, int seatCount, bool allowV3Fields)
        {
            var items = ProjectionJson.Array(participants, seatCount);
            if (items.Length != seatCount) throw new FormatException("Invalid coop participant count");
            var seats = new Participant[seatCount];
            for (var index = 0; index < items.Length; index += 1)
            {
                var seat = items[index];
                if (allowV3Fields)
                    ProjectionJson.ObjectFields(seat, "seat", "petId", "level", "hp", "maxHp", "attack", "defense",
                        "critRateBp", "critDamageBp", "mana", "rage", "shield", "shieldTurns", "cooldowns",
                        "statuses", "contribution", "alive", "skillLevels", "form", "rank", "name",
                        "hasUltimate", "ultimateReady", "passives", "fireZoneTurns");
                else
                    ProjectionJson.ObjectFields(seat, "seat", "petId", "level", "hp", "maxHp", "attack", "defense",
                        "critRateBp", "critDamageBp", "mana", "rage", "shield", "shieldTurns", "cooldowns",
                        "statuses", "contribution", "alive", "skillLevels", "form", "rank", "name");

                if (Bounded(seat.Element("seat"), 0, seatCount - 1) != index) throw new FormatException("Invalid coop seat");
                var maxHealth = CombatValue(seat.Element("maxHp"), 1);
                var health = CombatValue(seat.Element("hp"), 0);
                if (health > maxHealth) throw new FormatException("Seat health exceeds its maximum");
                var cooldowns = ProjectionJson.Array(seat.Element("cooldowns"), 5)
                    .Select(item => Bounded(item, 0, MaxCooldown)).ToArray();
                if (cooldowns.Length != 5) throw new FormatException("Invalid coop cooldowns");
                var rankField = seat.Element("skillLevels");
                var skillLevels = rankField == null ? new[] { 1, 1, 1, 1, 1 }
                    : ProjectionJson.Array(rankField, 5).Select(item => Bounded(item, 1, 10)).ToArray();
                if (skillLevels.Length != 5) throw new FormatException("Invalid coop skill levels");
                var statuses = ProjectionJson.Array(seat.Element("statuses"), 8).Select(ReadStatus).ToArray();
                var contribution = seat.Element("contribution");
                ProjectionJson.ObjectFields(contribution, "damage", "healing", "shielding");
                var value = new Contribution(Unsigned(contribution.Element("damage")),
                    Unsigned(contribution.Element("healing")),
                    Unsigned(contribution.Element("shielding")));

                var hasUltimate = !allowV3Fields || ProjectionJson.Boolean(seat.Element("hasUltimate"));
                var ultimateReady = allowV3Fields && ProjectionJson.Boolean(seat.Element("ultimateReady"));
                var fireZoneTurns = allowV3Fields ? Bounded(seat.Element("fireZoneTurns"), 0, byte.MaxValue) : 0;
                var passives = allowV3Fields ? ProjectionJson.Array(seat.Element("passives"), 16)
                    .Select(passive => Text(passive, 1, 64)).ToArray() : Array.Empty<string>();

                seats[index] = new Participant(index, Text(seat.Element("petId"), 1, 64),
                    Bounded(seat.Element("level"), 1, 60), health, maxHealth,
                    CombatValue(seat.Element("attack"), 0), CombatValue(seat.Element("defense"), 0),
                    Bounded(seat.Element("critRateBp"), 0, 10_000), Bounded(seat.Element("critDamageBp"), 0, 100_000),
                    Bounded(seat.Element("mana"), 0, MaxMana), Bounded(seat.Element("rage"), 0, MaxRage),
                    CombatValue(seat.Element("shield"), 0), Bounded(seat.Element("shieldTurns"), 0, 100),
                    cooldowns, skillLevels, statuses, value, ProjectionJson.Boolean(seat.Element("alive")),
                    hasUltimate, ultimateReady, passives, fireZoneTurns,
                    seat.Element("form") == null ? 0 : Bounded(seat.Element("form"), 0, 3),
                    Rank(seat.Element("rank")),
                    seat.Element("name") == null ? null : Text(seat.Element("name"), 1, 128));
            }
            return seats;
        }

        private static string Rank(XElement value)
        {
            if (value == null) return null;
            var rank = Token(value, "S", "A", "B");
            return rank;
        }

        private static Status ReadStatus(XElement status)
        {
            ProjectionJson.ObjectFields(status, "kind", "value", "turns");
            return new Status(Token(status.Element("kind"), Statuses),
                Bounded(status.Element("value"), -100_000, 100_000), Bounded(status.Element("turns"), 0, 100));
        }

        private static Pending ReadPending(XElement pending, int seatCount)
        {
            if (pending == null || ProjectionJson.Type(pending) == "null")
            {
                if (pending != null && ProjectionJson.Scalar(pending, "null").Length != 0)
                    throw new FormatException("Invalid coop pending attack");
                return null;
            }
            ProjectionJson.ObjectFields(pending, "targets", "remaining", "damage");
            return new Pending(Bounded(pending.Element("targets"), 1, seatCount),
                Bounded(pending.Element("remaining"), 0, 10), CombatValue(pending.Element("damage"), 0));
        }

        public bool CanSwap(int first, int second)
        {
            if (first < 0 || first >= Cells || second < 0 || second >= Cells || first == second) return false;
            var row = first / Side;
            var col = first % Side;
            var otherRow = second / Side;
            var otherCol = second % Side;
            if (Math.Abs(row - otherRow) + Math.Abs(col - otherCol) != 1) return false;
            return Board[first] != null && Board[second] != null && Board[first].Identity != Board[second].Identity;
        }

        public int Cooldown(int slot) => slot < 0 || slot >= Own.Cooldowns.Count ? MaxCooldown : Own.Cooldowns[slot];

        public int SlotForAbility(string kind) => Array.IndexOf(AbilityKinds, kind);

        private static ulong? NullableUnsigned(XElement field)
        {
            if (ProjectionJson.Type(field) != "null") return Unsigned(field);
            if (ProjectionJson.Scalar(field, "null").Length != 0) throw new FormatException("Invalid projection null");
            return null;
        }

        private static string Text(XElement field, int minimum, int maximum)
        {
            var value = ProjectionJson.Scalar(field, "string");
            if (value.Length < minimum || value.Length > maximum) throw new FormatException("Invalid coop text");
            return value;
        }

        private static string Token(XElement field, params string[] allowed)
        {
            var value = ProjectionJson.Scalar(field, "string");
            if (!allowed.Contains(value)) throw new FormatException("Invalid coop token");
            return value;
        }

        private static ulong Unsigned(XElement field)
        {
            if (!ulong.TryParse(ProjectionJson.Scalar(field, "number"), NumberStyles.None,
                CultureInfo.InvariantCulture, out var value)) throw new FormatException("Invalid unsigned coop value");
            return value;
        }

        private static uint CombatValue(XElement field, uint minimum)
        {
            var value = Unsigned(field);
            if (value < minimum || value > MaxHealth) throw new FormatException("Coop combat value out of range");
            return (uint)value;
        }

        private static int Bounded(XElement field, int minimum, int maximum)
        {
            var value = ProjectionJson.Integer(field);
            if (value < minimum || value > maximum) throw new FormatException("Coop value out of range");
            return (int)value;
        }

        private static string Hex(XElement field)
        {
            var value = ProjectionJson.Scalar(field, "string");
            if (value.Length != 64 || !value.All(character => Uri.IsHexDigit(character)))
                throw new FormatException("Invalid coop digest");
            return value;
        }

        private sealed class Fields
        {
            public long Epoch;
            public string Reward;
            public string RulesetId;
            public int RulesetVersion;
            public string ContentHash;
            public string ConfigDigest;
            public int You;
            public string Phase;
            public int ActiveSeat;
            public int Turn;
            public int Round;
            public Boss Boss;
            public Ability[] Abilities = Array.Empty<Ability>();
            public string BossId;
            public Tile[] Board;
            public Participant[] Participants;
            public Pending Pending;
            public int? TurnTimeoutMs;
            public ulong? TurnDeadlineUnixMs;
            public ulong? TurnRemainingMs;
            public ulong? ServerUnixMs;
            public int? MaxRounds;
            public bool CanEndTurn;
            public int FireZoneActiveTurns;
            public int ChillReductionPm;
            public int[] FireZoneCells;
            public JewelEffect[] JewelFeedback = Array.Empty<JewelEffect>();
            public BoardTransition BoardMotion;
            public bool IsPrivateDuel;
            public DuelAction[] DuelActions = Array.Empty<DuelAction>();
            public DuelEffect[] DuelEffects = Array.Empty<DuelEffect>();
        }
    }
}
