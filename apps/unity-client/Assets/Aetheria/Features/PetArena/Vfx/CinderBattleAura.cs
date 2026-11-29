using System;
using UnityEngine;

namespace Aetheria.PetArena.Vfx
{
    public sealed class CinderBattleAura : IDisposable
    {
        private readonly ParticleSystem feathers, embers;
        private readonly Material material;
        private readonly Texture2D mask;
        private readonly Mesh shadowMesh;
        private readonly GameObject heroShadow, wardenShadow;

        public CinderBattleAura(Transform hero, Transform opponent, Transform crown)
        {
            mask = ArenaRuntimeAssets.CreateParticleTexture(32);
            material = ArenaRuntimeAssets.CreateMaterial("Phoenix glow and Pyrecrown sparks", mask);
            shadowMesh = ArenaRuntimeAssets.CreateQuad();
            heroShadow = ContactShadow(hero, 0f, new Vector3(.95f, 1f, .76f));
            wardenShadow = ContactShadow(opponent, -opponent.localPosition.y + .015f,
                new Vector3(2.8f, 1f, 1.75f));
            feathers = Create("Phoenix feather lights", hero, .56f, new Color(1f, .78f, .38f),
                new Color(1f, .40f, .55f), .36f);
            embers = Create("Pyrecrown rising embers", opponent, .30f, new Color(1f, .88f, .33f),
                new Color(1f, .28f, .06f), .58f);
            feathers.transform.position = hero.position + Vector3.up * .42f;
            embers.transform.position = new Vector3(crown.position.x,
                opponent.position.y + .72f, crown.position.z);
        }

        private GameObject ContactShadow(Transform owner, float ground, Vector3 size)
        {
            var shadow = new GameObject("Soft contact shadow");
            shadow.transform.SetParent(owner, false);
            shadow.transform.localPosition = new Vector3(0, ground, 0);
            shadow.transform.localScale = size;
            shadow.AddComponent<MeshFilter>().sharedMesh = shadowMesh;
            var renderer = shadow.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            var tint = new MaterialPropertyBlock();
            ArenaRuntimeAssets.SetColor(tint, new Color(.18f, .08f, .09f, .60f));
            renderer.SetPropertyBlock(tint);
            return shadow;
        }

        private ParticleSystem Create(string name, Transform actor, float radius, Color hot, Color cool, float speed)
        {
            var emitter = new GameObject(name);
            emitter.transform.SetParent(actor, false);
            var system = emitter.AddComponent<ParticleSystem>();
            system.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = system.main;
            main.playOnAwake = false;
            main.maxParticles = 48;
            main.startLifetime = new ParticleSystem.MinMaxCurve(1.15f, 2.1f);
            main.startSize = new ParticleSystem.MinMaxCurve(.065f, .15f);
            main.startSpeed = new ParticleSystem.MinMaxCurve(speed, speed * 1.8f);
            main.scalingMode = ParticleSystemScalingMode.Shape;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            var shape = system.shape;
            shape.shapeType = ParticleSystemShapeType.Cone;
            shape.angle = 15f;
            shape.radius = radius;
            shape.rotation = new Vector3(-90f, 0f, 0f);
            var color = system.colorOverLifetime;
            color.enabled = true;
            var gradient = new Gradient();
            gradient.SetKeys(new[] { new GradientColorKey(hot, 0f), new GradientColorKey(cool, 1f) },
                new[] { new GradientAlphaKey(0f, 0f), new GradientAlphaKey(.94f, .17f),
                    new GradientAlphaKey(.7f, .66f), new GradientAlphaKey(0f, 1f) });
            color.color = gradient;
            var renderer = emitter.GetComponent<ParticleSystemRenderer>();
            renderer.sharedMaterial = material;
            return system;
        }

        public void Present(bool warning, bool burning, bool reduced)
        {
            heroShadow.SetActive(true);
            wardenShadow.SetActive(true);
            float density = reduced ? .16f : 1f;
            SetRate(feathers, 7f * density);
            SetRate(embers, (burning ? 19f : warning ? 14f : 8f) * density);
        }

        private static void SetRate(ParticleSystem system, float rate)
        {
            var emission = system.emission;
            emission.rateOverTime = rate;
            if (!system.isPlaying) system.Play(false);
        }

        public void Stop()
        {
            heroShadow.SetActive(false);
            wardenShadow.SetActive(false);
            feathers.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
            embers.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
        }

        public void Dispose()
        {
            ArenaRuntimeAssets.Destroy(heroShadow);
            ArenaRuntimeAssets.Destroy(wardenShadow);
            ArenaRuntimeAssets.Destroy(shadowMesh);
            if (feathers != null) ArenaRuntimeAssets.Destroy(feathers.gameObject);
            if (embers != null) ArenaRuntimeAssets.Destroy(embers.gameObject);
            ArenaRuntimeAssets.Destroy(material);
            ArenaRuntimeAssets.Destroy(mask);
        }
    }
}
