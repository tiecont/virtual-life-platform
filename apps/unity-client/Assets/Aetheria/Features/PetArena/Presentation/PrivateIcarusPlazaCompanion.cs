using Aetheria.Icarus;
using Aetheria.World.Presentation;
using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    [RequireComponent(typeof(IcarusFirstPlayableActor))]
    internal sealed class PrivateIcarusPlazaCompanion : MonoBehaviour
    {
        private readonly RaycastHit[] groundHits = new RaycastHit[16];
        private readonly RaycastHit[] wallHits = new RaycastHit[16];
        private WorldPlayerMotor player;
        private IcarusFirstPlayableActor actor;
        private Vector3 heading, previousPlayerPosition;
        private float footOffset, radius, height;

        internal void Bind(WorldPlayerMotor owner)
        {
            player = owner;
            actor = GetComponent<IcarusFirstPlayableActor>();
            var bounds = actor.PlazaBodyBounds();
            if (bounds.size.y <= .01f)
                throw new System.InvalidOperationException("The private Plaza companion has no measurable body bounds.");
            footOffset = transform.position.y - bounds.min.y;
            height = bounds.size.y;
            radius = Mathf.Clamp(Mathf.Max(bounds.extents.x, bounds.extents.z), .24f, .45f);
            previousPlayerPosition = player.transform.position;
            heading = Vector3.ProjectOnPlane(player.transform.forward, Vector3.up).normalized;
            var spawn = DesiredPosition(previousPlayerPosition);
            transform.position = spawn + Vector3.up * footOffset;
            actor.PresentPlazaLocomotion(heading, 1f);
            actor.PresentPlazaLocomotion(Vector3.zero, 0);
        }

        private Vector3 DesiredPosition(Vector3 ownerPosition)
        {
            var side = Vector3.Cross(Vector3.up, heading);
            var position = ownerPosition - heading * 1.65f + side * .77f;
            position.x = Mathf.Clamp(position.x, player.WalkableMin.x + radius, player.WalkableMax.x - radius);
            position.z = Mathf.Clamp(position.z, player.WalkableMin.z + radius, player.WalkableMax.z - radius);
            var floor = float.NegativeInfinity;
            int hits = Physics.RaycastNonAlloc(position + Vector3.up * .65f, Vector3.down, groundHits,
                1.4f, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore);
            for (var index = 0; index < hits; index++)
            {
                var hit = groundHits[index];
                if (hit.collider == player.Controller || hit.normal.y < .65f) continue;
                floor = Mathf.Max(floor, hit.point.y);
            }
            position.y = float.IsNegativeInfinity(floor) ? ownerPosition.y : floor;
            return position;
        }

        private void LateUpdate()
        {
            if (player == null || actor == null) return;
            var ownerPosition = player.transform.position;
            var ownerStep = Vector3.ProjectOnPlane(ownerPosition - previousPlayerPosition, Vector3.up);
            previousPlayerPosition = ownerPosition;
            var delta = Time.deltaTime;
            if (ownerStep.sqrMagnitude > .000025f)
                heading = Vector3.RotateTowards(heading, ownerStep, delta * 8f, 0).normalized;
            var foot = transform.position - Vector3.up * footOffset;
            var destination = DesiredPosition(ownerPosition);
            var planar = Vector3.ProjectOnPlane(destination - foot, Vector3.up);
            var travel = Mathf.Min(5f * delta, Mathf.Max(0, planar.magnitude - .22f));
            var direction = planar.normalized;

            if (travel > 0)
            {
                var low = foot + Vector3.up * (radius + .08f);
                var high = foot + Vector3.up * Mathf.Max(radius + .08f, height - radius);
                int hits = Physics.CapsuleCastNonAlloc(low, high, radius, direction, wallHits, travel,
                    Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore);
                for (var index = 0; index < hits; index++)
                {
                    var hit = wallHits[index];
                    if (hit.collider == player.Controller || hit.normal.y >= .65f) continue;
                    travel = Mathf.Min(travel, Mathf.Max(0, hit.distance - .02f));
                }
            }

            var step = direction * travel;
            if (travel > 0) step.y = Mathf.MoveTowards(foot.y, destination.y, delta * 2f) - foot.y;
            transform.position += step;
            actor.PresentPlazaLocomotion(step, delta);
        }
    }
}
